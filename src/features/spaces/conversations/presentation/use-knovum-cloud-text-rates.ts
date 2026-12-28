import { useQueries } from "@tanstack/vue-query";
import { uniq } from "es-toolkit";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import { KNOVUM_CLOUD_PROVIDER_ID } from "../../../../foundation/ai/ai-target-collection";
import {
  summarizeTextCreditRate,
  type TextCreditRateSummary,
} from "../../../../foundation/ai/model-credit-pricing";
import { describeModelSpec } from "../../../../foundation/ai/model-spec";

/**
 * Resolves live Knovum Cloud per-1M token credit rates for `knovum_cloud` conversation models from
 * the local Rust catalog snapshot. Queries stay idle until `enabled` becomes true (e.g. first menu
 * open), and never query BYOK models or Desktop Agents.
 */
export function useKnovumCloudTextRates(
  modelIdentifiers: MaybeRefOrGetter<readonly string[]>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const uniqueIds = computed(() => (toValue(enabled) ? uniq(toValue(modelIdentifiers).filter(Boolean)) : []));
  const queries = useQueries({
    queries: computed(() =>
      uniqueIds.value.map((identifier) => ({
        queryKey: ["ai", "model-spec", KNOVUM_CLOUD_PROVIDER_ID, identifier] as const,
        queryFn: () => describeModelSpec(KNOVUM_CLOUD_PROVIDER_ID, identifier),
        staleTime: Infinity,
      })),
    ),
  });

  return computed<ReadonlyMap<string, TextCreditRateSummary>>(() => {
    const map = new Map<string, TextCreditRateSummary>();
    const ids = uniqueIds.value;
    for (let i = 0; i < ids.length; i++) {
      const rate = summarizeTextCreditRate(queries.value[i]?.data?.pricing);
      if (rate) map.set(ids[i]!, rate);
    }
    return map;
  });
}
