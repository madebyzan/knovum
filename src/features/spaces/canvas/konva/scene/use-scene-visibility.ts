import { useThrottleFn } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { SECTION_HEADER_HEIGHT } from "../../../model/structure/section-metrics";
import type { CanvasPoint } from "../../core/contracts/canvas-editor-port";
import type { ProjectedSection } from "../../core/document/structure-scene";
import type { CanvasCamera } from "../viewport/canvas-camera";
import type { CanvasScene } from "./canvas-scene";
import { showsNodeContent } from "./content-legibility";
import { useContentAdmission } from "./use-content-admission";
import {
  createSceneVisibilityIndex,
  hitTestSceneNodes,
  sceneOverscan,
  selectPrioritizedContentIds,
  visibleNodeIdsInBounds,
  visibleSceneIds,
} from "./viewport-culling";

/**
 * Culling cadence. The index query is cheap, but every result change reprojects the whole visible list and
 * patches the keyed scene layers, a cost that does not shrink with the size of the change - sampling every
 * frame would pay it five times as often for the same net work. The camera is therefore sampled on a fixed
 * interval and the travel-aware overscan covers the gap, while content mounting freezes during pans and
 * upgrades smoothly once settled via `useContentAdmission`.
 */
const SAMPLE_INTERVAL_MS = 80;

interface SceneVisibilityOptions {
  activeNodeId: MaybeRefOrGetter<string | undefined>;
  camera: CanvasCamera;
  /** Visible host container size; bounds DOM card mounting in split-screen reading without resizing stage. */
  contentSize?: { width: number; height: number };
  nodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
  relationIds: MaybeRefOrGetter<ReadonlySet<string>>;
  /** When false (focus mode / inactive retained canvas), visibility pauses until re-enabled. */
  renderingEnabled?: MaybeRefOrGetter<boolean>;
  /** Lineage relations the selection explains; other lineage lines stay hidden. */
  revealedRelationIds: MaybeRefOrGetter<ReadonlySet<string>>;
  scene: MaybeRefOrGetter<CanvasScene>;
  sections: MaybeRefOrGetter<readonly ProjectedSection[]>;
  sectionIds: MaybeRefOrGetter<ReadonlySet<string>>;
  /** The culled extent: the stage surface, so a moving host edge never changes what is mounted. */
  size: { width: number; height: number };
}

function sameSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) return false;
  for (const value of left) {
    if (!right.has(value)) return false;
  }
  return true;
}

export function useSceneVisibility(options: SceneVisibilityOptions) {
  const culledSectionIds = shallowRef<ReadonlySet<string>>(new Set());
  const culledNodeIds = shallowRef<ReadonlySet<string>>(new Set());
  /** The visible nodes legible at the current zoom; only these mount their content. */
  const legibleNodeIds = shallowRef<ReadonlySet<string>>(new Set());
  const culledRelationIds = shallowRef<ReadonlySet<string>>(new Set());
  const selectedRelationIds = computed(() => {
    const keyByRelationId = toValue(options.scene).relationKeyByRelationId;
    return new Set([...toValue(options.relationIds)].flatMap((id) => keyByRelationId.get(id) ?? []));
  });
  const hiddenLineageKeys = computed(() => {
    const revealed = toValue(options.revealedRelationIds);
    return new Set(
      toValue(options.scene)
        .relations.filter(
          ({ lineage, relations }) => lineage && !relations.some(({ id }) => revealed.has(id)),
        )
        .map(({ key }) => key),
    );
  });
  const visibleNodeIds = computed(() => {
    const ids = new Set(culledNodeIds.value);
    for (const id of toValue(options.nodeIds)) ids.add(id);
    return ids;
  });
  const visibleContentNodeIds = computed(() => {
    const ids = new Set(admittedContentIds.value);
    const activeNodeId = toValue(options.activeNodeId);
    if (activeNodeId) ids.add(activeNodeId);
    return ids;
  });
  const visibleRelationIds = computed(() => {
    const ids = new Set([...culledRelationIds.value].filter((key) => !hiddenLineageKeys.value.has(key)));
    for (const id of selectedRelationIds.value) ids.add(id);
    return ids;
  });

  const visibilityIndex = computed(() => {
    const currentScene = toValue(options.scene);
    return createSceneVisibilityIndex(
      currentScene.nodes,
      currentScene.relations,
      toValue(options.sections).map(({ section, bounds, layout, temporarilyExpanded }) => ({
        key: section.id,
        bounds: {
          x: bounds.left,
          y: bounds.top,
          width: bounds.right - bounds.left,
          height:
            layout.collapsed && !temporarilyExpanded ? SECTION_HEADER_HEIGHT : bounds.bottom - bounds.top,
        },
      })),
    );
  });

  let sampled = options.camera.get();
  let disposed = false;
  let dirtyWhilePaused = false;

  function resolveContentBounds() {
    const host = options.contentSize;
    if (!host || host.width <= 1 || host.height <= 1) return options.size;
    return {
      width: Math.min(options.size.width, host.width),
      height: Math.min(options.size.height, host.height),
    };
  }

  function prioritizedContentIds() {
    const active = toValue(options.activeNodeId);
    const selected = toValue(options.nodeIds);
    if (!active) return selected;
    const merged = new Set(selected);
    merged.add(active);
    return merged;
  }

  function computeLegibleNodeIds(
    camera: ReturnType<CanvasCamera["get"]>,
    visibleNodes: ReadonlySet<string>,
    overscan: ReturnType<typeof sceneOverscan>,
  ): ReadonlySet<string> {
    if (!showsNodeContent(camera.zoom)) return new Set<string>();
    const contentBounds = resolveContentBounds();
    const rawLegible =
      contentBounds.width === options.size.width && contentBounds.height === options.size.height
        ? visibleNodes
        : visibleNodeIdsInBounds(visibilityIndex.value, camera, contentBounds, overscan);
    return selectPrioritizedContentIds({
      candidateIds: rawLegible,
      scene: toValue(options.scene),
      viewport: camera,
      viewportSize: contentBounds,
      prioritizedIds: prioritizedContentIds(),
    });
  }

  function updateVisibility() {
    if (disposed) return;
    if (options.renderingEnabled !== undefined && !toValue(options.renderingEnabled)) {
      dirtyWhilePaused = true;
      return;
    }
    dirtyWhilePaused = false;
    const camera = options.camera.get();
    const travel = { x: camera.x - sampled.x, y: camera.y - sampled.y };
    sampled = camera;
    const overscan = sceneOverscan(travel);
    const visible = visibleSceneIds(visibilityIndex.value, camera, options.size, overscan);
    if (!sameSet(culledNodeIds.value, visible.nodes)) culledNodeIds.value = visible.nodes;
    const legible = computeLegibleNodeIds(camera, visible.nodes, overscan);
    if (!sameSet(legibleNodeIds.value, legible)) legibleNodeIds.value = legible;
    if (!sameSet(culledSectionIds.value, visible.sections)) culledSectionIds.value = visible.sections;
    if (!sameSet(culledRelationIds.value, visible.relations)) culledRelationIds.value = visible.relations;
  }

  updateVisibility();
  const admittedContentIds = useContentAdmission(options.camera, legibleNodeIds, {
    progressiveInitial: true,
  });
  const scheduleVisibilityUpdate = useThrottleFn(updateVisibility, SAMPLE_INTERVAL_MS, true, true);
  watch(
    [
      () => toValue(options.scene),
      () => toValue(options.sections),
      () => options.size.width,
      () => options.size.height,
      () => options.contentSize?.width,
      () => options.contentSize?.height,
    ],
    scheduleVisibilityUpdate,
  );
  watch(
    () => (options.renderingEnabled === undefined ? true : toValue(options.renderingEnabled)),
    (enabled) => {
      if (enabled && dirtyWhilePaused) updateVisibility();
    },
  );
  const stopObserving = options.camera.observeFrames(scheduleVisibilityUpdate);
  const stopSettled = options.camera.observeSettled(updateVisibility);
  onScopeDispose(() => {
    disposed = true;
    stopObserving();
    stopSettled();
  });
  const visibleSections = computed(() => {
    const selectedSectionIds = toValue(options.sectionIds);
    return toValue(options.sections).filter(
      ({ section, temporarilyExpanded }) =>
        culledSectionIds.value.has(section.id) || selectedSectionIds.has(section.id) || temporarilyExpanded,
    );
  });
  function hitTestNode(point: CanvasPoint): string | undefined {
    return hitTestSceneNodes(visibilityIndex.value, toValue(options.scene), point)?.node.id;
  }
  return {
    hitTestNode,
    selectedRelationIds,
    visibleContentNodeIds,
    visibleNodeIds,
    visibleRelationIds,
    visibleSections,
  };
}
