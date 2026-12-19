import { queryOptions, useQuery } from "@tanstack/vue-query";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import type { ExportTarget } from "../assets/export/target";

/**
 * Asks what a target can be saved as, once the formats are being looked at.
 * Nothing is asked of the engine while the menu stays closed.
 */
export function useExportFormats(
  target: MaybeRefOrGetter<ExportTarget | undefined>,
  open: MaybeRefOrGetter<boolean>,
) {
  return useQuery(
    computed(() => {
      const currentTarget = toValue(target);
      return queryOptions({
        queryKey: ["spaces", "export-formats", currentTarget?.key ?? "none"] as const,
        queryFn: () => currentTarget?.formats() ?? { formats: [], unavailable: null },
        enabled: toValue(open) && currentTarget !== undefined,
        staleTime: 0,
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      });
    }),
  );
}
