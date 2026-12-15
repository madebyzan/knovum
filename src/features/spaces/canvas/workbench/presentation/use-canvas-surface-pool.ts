import { computed, shallowRef, watch } from "vue";

import type { CanvasBackgroundPattern } from "../../../../../shared/contracts/generated/core/CanvasBackgroundPattern";
import type { StrictOmit } from "../../../../../shared/contracts/strict-omit";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceRelation } from "../../../model/relations/relation";
import type { SpacePersistenceState } from "../../../session/persistence-state";
import { referencedSpaceIds } from "../../../session/workbench-tab";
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
  openTabs: () => readonly { spaceId: string }[];
  liveSnapshot: () => FrozenCanvasSurfaceSlot;
}

/**
 * Maintains an LRU pool of up to `MAX_MOUNTED_CANVAS_SURFACES` mounted canvas hosts.
 *
 * The active slot binds live reactive state from the Space store. Inactive slots stay mounted with
 * their last frozen snapshot so returning to a recent Space is instant (0ms Konva rebuild) while
 * hidden slots perform zero reactive re-projection when another Space changes.
 */
export function useCanvasSurfacePool(options: CanvasSurfacePoolOptions) {
  const orderedIds = shallowRef<string[]>([]);
  const frozenBySpaceId = new Map<string, FrozenCanvasSurfaceSlot>();
  let currentActiveSnapshot: FrozenCanvasSurfaceSlot | undefined;

  function touchSlot(spaceId: string) {
    const next = orderedIds.value.filter((id) => id !== spaceId);
    next.push(spaceId);
    while (next.length > MAX_MOUNTED_CANVAS_SURFACES) {
      const evicted = next.shift();
      if (evicted && evicted !== spaceId) frozenBySpaceId.delete(evicted);
    }
    orderedIds.value = next;
  }

  watch(
    options.activeSpaceId,
    (nextId, previousId) => {
      if (previousId && previousId !== nextId && currentActiveSnapshot?.spaceId === previousId) {
        frozenBySpaceId.set(previousId, currentActiveSnapshot);
      }
      frozenBySpaceId.delete(nextId);
      currentActiveSnapshot = options.liveSnapshot();
      touchSlot(nextId);
    },
    { flush: "sync", immediate: true },
  );

  watch(
    options.liveSnapshot,
    (snapshot) => {
      if (snapshot.spaceId === options.activeSpaceId()) currentActiveSnapshot = snapshot;
    },
    { flush: "sync", immediate: true },
  );

  watch(
    options.openTabs,
    (tabs) => {
      const activeId = options.activeSpaceId();
      const referenced = new Set(referencedSpaceIds(tabs as never));
      referenced.add(activeId);
      const retained = orderedIds.value.filter((id) => {
        if (referenced.has(id)) return true;
        frozenBySpaceId.delete(id);
        return false;
      });
      if (retained.length !== orderedIds.value.length) orderedIds.value = retained;
    },
    { flush: "sync" },
  );

  const slots = computed<readonly CanvasSurfaceSlotState[]>(() => {
    const activeId = options.activeSpaceId();
    const live = options.liveSnapshot();
    const mountedSlots: CanvasSurfaceSlotState[] = [];
    for (const id of orderedIds.value) {
      if (id === activeId) {
        mountedSlots.push({ ...live, active: true });
        continue;
      }
      const frozen = frozenBySpaceId.get(id);
      if (frozen) mountedSlots.push({ ...frozen, active: false });
    }
    return mountedSlots;
  });

  return { slots };
}
