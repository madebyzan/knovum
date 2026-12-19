import { useQuery } from "@tanstack/vue-query";
import { computed, type Ref } from "vue";

import { queryClient } from "../../../foundation/query/query-client";
import { loadNodeWikiLinks } from "../session/knowledge/wikilink-operations";
import { nodeWikiLinksKey } from "../structure/wikilinks-query";

/**
 * Loads reactive incoming backlinks, unresolved title mentions, and outgoing links for a document
 * node, keyed by `(spaceId, nodeId)` so mutations and external sync invalidate automatically.
 */
export function useNodeWikiLinks(
  spaceId: () => string | undefined,
  nodeId: () => string,
  active: Ref<boolean>,
) {
  const query = useQuery(
    {
      queryKey: computed(() => nodeWikiLinksKey(spaceId() ?? "", nodeId())),
      queryFn: async () => {
        const currentSpaceId = spaceId();
        if (!currentSpaceId) return { backlinks: [], unresolvedMentions: [], outgoing: [] };
        return loadNodeWikiLinks(currentSpaceId, nodeId());
      },
      enabled: computed(() => Boolean(active.value && spaceId() && nodeId())),
      staleTime: 30_000,
    },
    queryClient,
  );

  const backlinks = computed(() => query.data.value?.backlinks ?? []);
  const unresolvedBacklinks = computed(() => query.data.value?.unresolvedMentions ?? []);
  const outgoing = computed(() => query.data.value?.outgoing ?? []);
  const totalBacklinkCount = computed(() => backlinks.value.length + unresolvedBacklinks.value.length);

  return {
    backlinks,
    unresolvedBacklinks,
    outgoing,
    totalBacklinkCount,
    isLoading: query.isLoading,
  };
}
