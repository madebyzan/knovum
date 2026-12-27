import { useThrottleFn } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { sectionDisplayBounds } from "../../../model/structure/section-dimensions";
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

/**
 * Only returns the selected node ID when a single node is selected.
 * Multi-selection (marquee / Select All) returns `undefined` so selecting dozens or hundreds of
 * nodes never triggers visibility recomputation.
 */
function singleSelectedId(selected: ReadonlySet<string>): string | undefined {
  if (selected.size !== 1) return undefined;
  return selected.values().next().value;
}

export function useSceneVisibility(options: SceneVisibilityOptions) {
  const culledSectionIds = shallowRef<ReadonlySet<string>>(new Set());
  const culledNodeIds = shallowRef<ReadonlySet<string>>(new Set());
  /** The visible nodes legible at the current zoom; only these mount their content. */
  const legibleNodeIds = shallowRef<ReadonlySet<string>>(new Set());
  const culledRelationIds = shallowRef<ReadonlySet<string>>(new Set());

  const singleSelectedNodeId = computed(() => singleSelectedId(toValue(options.nodeIds)));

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
  const visibleNodeIds = computed<ReadonlySet<string>>(() => {
    const culled = culledNodeIds.value;
    const singleId = singleSelectedNodeId.value;
    if (!singleId || culled.has(singleId)) return culled;
    const merged = new Set(culled);
    merged.add(singleId);
    return merged;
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
      toValue(options.sections).map(({ section, bounds, layout, temporarilyExpanded }) => {
        const display = sectionDisplayBounds(bounds, layout.collapsed && !temporarilyExpanded);
        return {
          key: section.id,
          bounds: {
            x: display.left,
            y: display.top,
            width: display.right - display.left,
            height: display.bottom - display.top,
          },
        };
      }),
    );
  });

  let sampled = options.camera.get();
  let disposed = false;
  let dirtyWhilePaused = false;

  /**
   * Only the actively edited/playing node (`activeNodeId`) forces a passive Canvas node to mount
   * as DOM. Selecting a node with a single click keeps passive Canvas nodes on Konva so clicking
   * never flashes, changes card chrome/crop, or triggers tile re-bakes.
   */
  function forcedDomIds(): ReadonlySet<string> {
    const active = toValue(options.activeNodeId);
    return active ? new Set([active]) : new Set();
  }

  /** Priority order among nodes that ALREADY require DOM (e.g. notes/text beyond the DOM cap). */
  function admissionPriorityIds(): ReadonlySet<string> {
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
    const forced = forcedDomIds();
    const prioritized = admissionPriorityIds();
    const domRequired = options.domRequiredIds ? toValue(options.domRequiredIds) : undefined;
    const domCandidates = new Set<string>();
    for (const id of visibleNodes) {
      const sceneNode = scene.nodesById.get(id);
      if (sceneNode && requiresDomContent(sceneNode, forced, domRequired)) {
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
  // Register visibility reset BEFORE `useContentAdmission` so `legibleNodeIds` is already updated
  // for the incoming Space when `useContentAdmission` resets and hydrates its admitted set.
  const stopReset = options.camera.observeReset((camera) => {
    sampled = camera;
    if (options.renderingEnabled !== undefined && !toValue(options.renderingEnabled)) {
      dirtyWhilePaused = true;
      if (culledNodeIds.value.size > 0) culledNodeIds.value = new Set();
      if (legibleNodeIds.value.size > 0) legibleNodeIds.value = new Set();
      if (culledSectionIds.value.size > 0) culledSectionIds.value = new Set();
      if (culledRelationIds.value.size > 0) culledRelationIds.value = new Set();
      return;
    }
    updateVisibility();
  });
  const admittedContentIds = useContentAdmission(options.camera, legibleNodeIds, {
    progressiveInitial: true,
  });
  const visibleContentNodeIds = computed<ReadonlySet<string>>(() => {
    const admitted = admittedContentIds.value;
    const active = toValue(options.activeNodeId);
    if (!active || admitted.has(active)) return admitted;
    const merged = new Set(admitted);
    merged.add(active);
    return merged;
  });
  const scheduleVisibilityUpdate = useThrottleFn(updateVisibility, SAMPLE_INTERVAL_MS, true, true);
  // Structural/document commits (e.g. drop settlement) update visibility immediately so newly
  // entered tiles/nodes never lag by up to 80ms after a drag commit.
  watch([() => toValue(options.scene), () => toValue(options.sections)], updateVisibility);
  watch(
    [
      () => (options.domRequiredIds ? toValue(options.domRequiredIds) : undefined),
      () => toValue(options.activeNodeId),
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
    stopReset();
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
    targetContentNodeIds: legibleNodeIds,
    visibleContentNodeIds,
    visibleNodeIds,
    visibleRelationIds,
    visibleSections,
  };
}
