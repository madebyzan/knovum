import { computed, onScopeDispose, shallowRef, watch } from "vue";

import type { CanvasBackgroundPattern } from "../../../../../shared/contracts/generated/core/CanvasBackgroundPattern";
import type { StrictOmit } from "../../../../../shared/contracts/strict-omit";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceRelation } from "../../../model/relations/relation";
import type { SpacePersistenceState } from "../../../session/persistence-state";
import { referencedSpaceIds, type SpaceWorkbenchTab } from "../../../session/workbench-tab";
import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import type { CanvasSceneInput } from "../../core/contracts/canvas-surface";

export const MAX_MOUNTED_CANVAS_SURFACES = 3;

interface CanvasWikiLinkSnapshot {
  nodeById: ReadonlyMap<string, SpaceCanvasNode>;
  uniqueNodeByTitleNorm: ReadonlyMap<string, SpaceCanvasNode>;
  resolvedTitleSet: ReadonlySet<string>;
}

export interface CanvasSurfaceSlotState {
  spaceId: string;
  active: boolean;
  sceneInput: CanvasSceneInput;
  exchangeRelations: readonly SpaceRelation[];
  focusNodeIds: readonly string[];
  groupScopePath: readonly string[];
  backgroundPattern: CanvasBackgroundPattern;
  persistence: SpacePersistenceState;
  hasCanvasObjects: boolean;
  initialViewState: CanvasViewport | null | undefined;
  wikiLinkSnapshot: CanvasWikiLinkSnapshot;
}

type FrozenCanvasSurfaceSlot = StrictOmit<CanvasSurfaceSlotState, "active">;

interface CanvasSurfacePoolOptions {
  activeSpaceId: () => string;
  activeSpaceLoading?: () => boolean;
  /**
   * Yields one animation frame before mounting a cold (unmounted) Space so Frame 0 paints the
   * clicked tab highlight immediately on WKWebView. Warm mounted slots always activate
   * synchronously on Frame 0 with zero blank frames.
   */
  deferSwitchFrame?: boolean;
  openTabs: () => readonly SpaceWorkbenchTab[];
  liveSnapshot: () => FrozenCanvasSurfaceSlot;
}

function sameStringList(left: readonly string[], right: readonly string[]): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function sameNumberMap(left: ReadonlyMap<string, number>, right: ReadonlyMap<string, number>): boolean {
  if (left === right) return true;
  if (left.size !== right.size) return false;
  for (const [key, value] of left) {
    if (right.get(key) !== value) return false;
  }
  return true;
}

function sameSceneInput(previous: FrozenCanvasSurfaceSlot, next: FrozenCanvasSurfaceSlot): boolean {
  if (previous.sceneInput.editSnapshot !== next.sceneInput.editSnapshot) return false;
  if (previous.sceneInput.nodes !== next.sceneInput.nodes) return false;
  if (previous.exchangeRelations !== next.exchangeRelations) return false;
  if (!sameNumberMap(previous.sceneInput.sourceUpdateCounts, next.sceneInput.sourceUpdateCounts)) {
    return false;
  }
  const prevRelations = previous.sceneInput.relations;
  const nextRelations = next.sceneInput.relations;
  if (prevRelations.length !== nextRelations.length) return false;
  for (let index = 0; index < prevRelations.length; index += 1) {
    if (prevRelations[index] !== nextRelations[index]) return false;
  }
  return true;
}

function reuseList(previous: readonly string[], next: readonly string[]): readonly string[] {
  return sameStringList(previous, next) ? previous : next;
}

function stabilizeLiveSnapshot(
  live: FrozenCanvasSurfaceSlot,
  previous: FrozenCanvasSurfaceSlot | undefined,
): FrozenCanvasSurfaceSlot {
  if (!previous || previous.spaceId !== live.spaceId) return live;
  const sceneInput = sameSceneInput(previous, live) ? previous.sceneInput : live.sceneInput;
  const wikiLinkSnapshot =
    previous.sceneInput.nodes === live.sceneInput.nodes
      ? previous.wikiLinkSnapshot
      : live.wikiLinkSnapshot;
  const focusNodeIds = reuseList(previous.focusNodeIds, live.focusNodeIds);
  const groupScopePath = reuseList(previous.groupScopePath, live.groupScopePath);
  return { ...live, sceneInput, wikiLinkSnapshot, focusNodeIds, groupScopePath };
}

/**
 * Maintains an LRU pool of up to `MAX_MOUNTED_CANVAS_SURFACES` mounted canvas hosts.
 *
 * `mountedIds` preserves insertion order so Vue never moves mounted `<SpaceCanvasSlot>` subtrees
 * (`KonvaStage` canvases + `<Teleport>` card trees) via `insertBefore` on WebKit, while `lruOrder`
 * tracks eviction recency separately. Warm slots activate synchronously on Frame 0 and reuse
 * identical `sceneInput`, `focusNodeIds`, `groupScopePath`, `wikiLinkSnapshot`, and inactive slot
 * references for 0ms visual switching.
 */
export function useCanvasSurfacePool(options: CanvasSurfacePoolOptions) {
  const mountedIds = shallowRef<string[]>([]);
  const revealedSpaceId = shallowRef<string>();
  const lruOrder: string[] = [];
  const frozenBySpaceId = new Map<string, CanvasSurfaceSlotState>();
  let currentActiveSnapshot: FrozenCanvasSurfaceSlot | undefined;
  let switchFrame: number | undefined;

  function cancelDeferredSwitch() {
    if (switchFrame === undefined) return;
    cancelAnimationFrame(switchFrame);
    switchFrame = undefined;
  }

  function recordLruUse(spaceId: string) {
    const existingIndex = lruOrder.indexOf(spaceId);
    if (existingIndex >= 0) lruOrder.splice(existingIndex, 1);
    lruOrder.push(spaceId);
  }

  function touchSlot(spaceId: string) {
    recordLruUse(spaceId);
    const alreadyMounted = mountedIds.value.includes(spaceId);
    const evictedIds = new Set<string>();
    while (lruOrder.length > MAX_MOUNTED_CANVAS_SURFACES) {
      const evicted = lruOrder.shift();
      if (evicted && evicted !== spaceId) {
        evictedIds.add(evicted);
        frozenBySpaceId.delete(evicted);
      }
    }
    if (alreadyMounted && evictedIds.size === 0) return;
    const next =
      evictedIds.size > 0 ? mountedIds.value.filter((id) => !evictedIds.has(id)) : [...mountedIds.value];
    if (!alreadyMounted) next.push(spaceId);
    mountedIds.value = next;
  }

  function activateSlot(spaceId: string) {
    const restored = frozenBySpaceId.get(spaceId);
    frozenBySpaceId.delete(spaceId);
    currentActiveSnapshot = stabilizeLiveSnapshot(options.liveSnapshot(), restored);
    revealedSpaceId.value = spaceId;
    touchSlot(spaceId);
  }

  function freezePreviousSlot(previousId: string | undefined, nextId: string) {
    if (previousId && previousId !== nextId && currentActiveSnapshot?.spaceId === previousId) {
      frozenBySpaceId.set(previousId, { ...currentActiveSnapshot, active: false });
    }
  }

  function scheduleDeferredSwitch(spaceId: string) {
    revealedSpaceId.value = undefined;
    switchFrame = requestAnimationFrame(() => {
      switchFrame = undefined;
      if (options.activeSpaceId() !== spaceId || options.activeSpaceLoading?.()) return;
      activateSlot(spaceId);
    });
  }

  watch(
    [options.activeSpaceId, () => Boolean(options.activeSpaceLoading?.())],
    ([nextId, loading], previous) => {
      cancelDeferredSwitch();
      const previousId = previous?.[0];
      freezePreviousSlot(previousId, nextId);
      if (loading) {
        if (previousId !== nextId) currentActiveSnapshot = undefined;
        revealedSpaceId.value = undefined;
        return;
      }
      const needsColdMount = !mountedIds.value.includes(nextId);
      if (
        options.deferSwitchFrame &&
        needsColdMount &&
        mountedIds.value.length > 0 &&
        previousId !== undefined &&
        previousId !== nextId
      ) {
        scheduleDeferredSwitch(nextId);
        return;
      }
      activateSlot(nextId);
    },
    { flush: "sync", immediate: true },
  );

  watch(
    options.liveSnapshot,
    (snapshot) => {
      if (
        !options.activeSpaceLoading?.() &&
        snapshot.spaceId === options.activeSpaceId() &&
        mountedIds.value.includes(snapshot.spaceId)
      ) {
        currentActiveSnapshot = stabilizeLiveSnapshot(snapshot, currentActiveSnapshot);
      }
    },
    { flush: "pre", immediate: true },
  );

  watch(
    options.openTabs,
    (tabs) => {
      const activeId = options.activeSpaceId();
      const referenced = new Set(referencedSpaceIds(tabs));
      referenced.add(activeId);
      const retained = mountedIds.value.filter((id) => {
        if (referenced.has(id)) return true;
        frozenBySpaceId.delete(id);
        const lruIndex = lruOrder.indexOf(id);
        if (lruIndex >= 0) lruOrder.splice(lruIndex, 1);
        return false;
      });
      if (retained.length !== mountedIds.value.length) mountedIds.value = retained;
    },
    { flush: "sync" },
  );

  onScopeDispose(cancelDeferredSwitch);

  const slots = computed<readonly CanvasSurfaceSlotState[]>(() => {
    const activeId = options.activeSpaceId();
    const loading = Boolean(options.activeSpaceLoading?.());
    const canReveal = !loading && revealedSpaceId.value === activeId;
    const live = stabilizeLiveSnapshot(options.liveSnapshot(), currentActiveSnapshot);
    const mountedSlots: CanvasSurfaceSlotState[] = [];
    for (const id of mountedIds.value) {
      if (id === activeId && canReveal) {
        mountedSlots.push({ ...live, active: true });
        continue;
      }
      const frozen = frozenBySpaceId.get(id);
      if (frozen) mountedSlots.push(frozen);
    }
    return mountedSlots;
  });

  const switching = computed(() => {
    const activeId = options.activeSpaceId();
    return Boolean(options.activeSpaceLoading?.()) || revealedSpaceId.value !== activeId;
  });

  return { slots, switching };
}
