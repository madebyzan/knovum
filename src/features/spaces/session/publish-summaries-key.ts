import type { ComputedRef, InjectionKey } from "vue";

import type { NodePublishSummary } from "../../../shared/contracts/generated/spaces/NodePublishSummary";

export interface SpacePublishSummariesContext {
  readonly summaryByNodeId: ComputedRef<ReadonlyMap<string, NodePublishSummary>>;
  readonly refresh: () => Promise<void>;
}

export const SPACE_PUBLISH_SUMMARIES_KEY: InjectionKey<SpacePublishSummariesContext> =
  Symbol("space-publish-summaries");
