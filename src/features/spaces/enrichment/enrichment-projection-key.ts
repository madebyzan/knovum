import type { InjectionKey, Ref } from "vue";

import type { EnrichmentJobProjection } from "../../../shared/contracts/generated/spaces/EnrichmentJobProjection";

export const enrichmentProjectionKey: InjectionKey<Ref<EnrichmentJobProjection[]>> =
  Symbol("enrichment-jobs");
