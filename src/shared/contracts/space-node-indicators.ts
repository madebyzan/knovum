import type { ComputedRef, InjectionKey } from "vue";

export interface SpaceNodeExternalIndicator {
  readonly count: number;
  readonly hasDrift: boolean;
  readonly latestActivityAt?: number | null;
}

export interface SpaceNodeIndicatorsContext {
  readonly indicatorByNodeId: ComputedRef<ReadonlyMap<string, SpaceNodeExternalIndicator>>;
  readonly refresh: () => Promise<void>;
}

export const SPACE_NODE_INDICATORS_KEY: InjectionKey<SpaceNodeIndicatorsContext> =
  Symbol("space-node-indicators");
