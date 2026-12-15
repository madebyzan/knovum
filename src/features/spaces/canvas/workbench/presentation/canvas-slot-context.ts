import { computed, inject, provide, type ComputedRef, type InjectionKey } from "vue";

import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import { useSpaceStore } from "../../../session/space-store";

export interface CanvasSlotContext {
  spaceId: ComputedRef<string>;
  active: ComputedRef<boolean>;
  nodeById: ComputedRef<ReadonlyMap<string, SpaceCanvasNode>>;
  uniqueNodeByTitleNorm: ComputedRef<ReadonlyMap<string, SpaceCanvasNode>>;
  resolvedTitleSet: ComputedRef<ReadonlySet<string>>;
}

const canvasSlotContextKey: InjectionKey<CanvasSlotContext> = Symbol("canvas-slot-context");

export function provideCanvasSlotContext(context: CanvasSlotContext) {
  provide(canvasSlotContextKey, context);
}

/**
 * Resolves the owning Space context for a mounted canvas card. Inside an LRU-retained canvas slot,
 * this stays pinned to the slot's Space and frozen lookup tables while inactive so switching Spaces
 * never triggers reactive re-renders in hidden cards.
 */
export function useCanvasSlotContext(): CanvasSlotContext {
  const provided = inject(canvasSlotContextKey, undefined);
  if (provided) return provided;
  const store = useSpaceStore();
  return {
    spaceId: computed(() => store.activeSpaceId ?? ""),
    active: computed(() => true),
    nodeById: computed(() => store.nodeById),
    uniqueNodeByTitleNorm: computed(() => store.uniqueNodeByTitleNorm),
    resolvedTitleSet: computed(() => store.resolvedTitleSet),
  };
}
