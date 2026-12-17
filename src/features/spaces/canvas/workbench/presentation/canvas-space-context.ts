import { computed, inject, provide, type ComputedRef, type InjectionKey } from "vue";

import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import { useSpaceStore } from "../../../session/space-store";

interface CanvasSpaceContext {
  spaceId: ComputedRef<string>;
  active: ComputedRef<boolean>;
  nodeById: ComputedRef<ReadonlyMap<string, SpaceCanvasNode>>;
  uniqueNodeByTitleNorm: ComputedRef<ReadonlyMap<string, SpaceCanvasNode>>;
  resolvedTitleSet: ComputedRef<ReadonlySet<string>>;
}

const canvasSpaceContextKey: InjectionKey<CanvasSpaceContext> = Symbol("canvas-space-context");

export function provideCanvasSpaceContext(context: CanvasSpaceContext) {
  provide(canvasSpaceContextKey, context);
}

/**
 * Resolves the owning Space context provided by the active SpaceCanvas stage so mounted canvas
 * node surfaces read a single consistent Space ID, active flag, and lookup table set.
 */
export function useCanvasSpaceContext(): CanvasSpaceContext {
  const provided = inject(canvasSpaceContextKey, undefined);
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
