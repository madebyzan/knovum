import { queryOptions, useQuery } from "@tanstack/vue-query";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import { loadImageOperationCapabilities } from "../actions/image-operation";

function capabilityQuery<T>(key: string, queryFn: () => Promise<T>, open: MaybeRefOrGetter<boolean>) {
  return queryOptions({
    queryKey: ["spaces", key] as const,
    queryFn,
    enabled: computed(() => toValue(open)),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useImageOperationCapabilities(open: MaybeRefOrGetter<boolean>) {
  return useQuery(capabilityQuery("image-operation-capabilities", loadImageOperationCapabilities, open));
}
