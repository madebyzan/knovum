import { useThrottleFn } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { SECTION_HEADER_HEIGHT } from "../../../model/structure/section-metrics";
import type { CanvasPoint } from "../../core/contracts/canvas-editor-port";
import type { ProjectedSection } from "../../core/document/structure-scene";
import type { CanvasCamera } from "../viewport/canvas-camera";
import type { CanvasScene } from "./canvas-scene";
import { requiresDomContent } from "./content-dom-policy";
import { showsNodeContent } from "./content-legibility";
import { useContentAdmission } from "./use-content-admission";
import {
  createSceneVisibilityIndex,
  hitTestSceneNodes,
  sceneOverscan,
  selectPrioritizedContentIds,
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
  /** Nodes whose external decorations (e.g. derived-output or source-update badges) require DOM rendering. */
  domRequiredIds?: MaybeRefOrGetter<ReadonlySet<string>>;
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
  /** Single-selected node ID (undefined when empty or multi-selected so Select-All stays O(1)). */
  const singleSelectedNodeId = computed(() => {
    const selected = toValue(options.nodeIds);
    if (selected.size !== 1) return undefined;
    return selected.values().next().value;
  });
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
  /**
   * Strict viewport culling: never union large multi-selections (e.g. Select All) into visible nodes,
   * which would bypass spatial culling and thrash the 2048px tile cache with off-screen nodes.
   * Only a single selected node is kept visible for single-node transform handles.
   */
  const visibleNodeIds = computed(() => {
    const singleId = singleSelectedNodeId.value;
    if (!singleId || culledNodeIds.value.has(singleId)) return culledNodeIds.value;
    const ids = new Set(culledNodeIds.value);
    ids.add(singleId);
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

  /**
   * Only the actively edited node and a single selected node receive DOM priority.
   * Multi-selection must never promote hundreds of passive Canvas cards to DOM.
   */
  function prioritizedContentIds(): ReadonlySet<string> {
    const active = toValue(options.activeNodeId);
    const singleId = singleSelectedNodeId.value;
    if (!active && !singleId) return new Set();
    const merged = new Set<string>();
    if (active) merged.add(active);
    if (singleId) merged.add(singleId);
    return merged;
  }

  function computeLegibleNodeIds(
    camera: ReturnType<CanvasCamera["get"]>,
    visibleNodes: ReadonlySet<string>,
  ): ReadonlySet<string> {
    if (!showsNodeContent(camera.zoom)) return new Set<string>();
    const scene = toValue(options.scene);
    const prioritized = prioritizedContentIds();
    const domRequired = options.domRequiredIds ? toValue(options.domRequiredIds) : undefined;
    const domCandidates = new Set<string>();
    for (const id of visibleNodes) {
      const sceneNode = scene.nodesById.get(id);
      if (sceneNode && requiresDomContent(sceneNode, camera.zoom, prioritized, domRequired)) {
        domCandidates.add(id);
      }
    }
    return selectPrioritizedContentIds({
      candidateIds: domCandidates,
      scene,
      viewport: camera,
      viewportSize: options.size,
      prioritizedIds: prioritized,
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
    const legible = computeLegibleNodeIds(camera, visible.nodes);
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
      () => (options.domRequiredIds ? toValue(options.domRequiredIds) : undefined),
      singleSelectedNodeId,
      () => options.size.width,
      () => options.size.height,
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
        culledSectionIds.value.has(section.id) ||
        (selectedSectionIds.size === 1 && selectedSectionIds.has(section.id)) ||
        temporarilyExpanded,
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
