import { toValue, type MaybeRefOrGetter } from "vue";

import { queryClient } from "../../../../../foundation/query/query-client";
import { listProvenance } from "../persistence/knowledge-operations";
import { SPACE_KNOWLEDGE_QUERY_KEYS } from "./query-options";
import { useSpaceQuery } from "./use-space-query";

export function loadSpaceProvenance(spaceId: string, targetKind: "node" | "relation", targetId: string) {
  return queryClient.fetchQuery({
    queryKey: SPACE_KNOWLEDGE_QUERY_KEYS.provenance(spaceId, targetKind, targetId),
    queryFn: () => listProvenance(spaceId, targetKind, targetId),
  });
}

export function useSpaceProvenanceQuery(
  spaceId: MaybeRefOrGetter<string | null | undefined>,
  targetKind: "node" | "relation",
  targetId: MaybeRefOrGetter<string>,
) {
  return useSpaceQuery(
    spaceId,
    (id) => SPACE_KNOWLEDGE_QUERY_KEYS.provenance(id, targetKind, toValue(targetId)),
    (id) => listProvenance(id, targetKind, toValue(targetId)),
    () => Boolean(toValue(targetId)),
  );
}
