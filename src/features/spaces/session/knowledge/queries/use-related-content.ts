import { useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import { toast } from "../../../../../shared/ui/toast";
import {
  scheduleSpaceKnowledgeIndex,
  subscribeKnowledgeIndexChanges,
  subscribeKnowledgeIndexStatus,
  type KnowledgeIndexStatus,
} from "../../../structure/indexing/index-scheduler";
import { prepareTextEmbedding } from "../indexing/prepare-text-embedding";
import { SPACE_KNOWLEDGE_QUERY_KEYS } from "./query-options";
import { listRelatedContent } from "./related-content";

const RELATED_CONTENT_STALE_TIME_MS = 5 * 60_000;

export function useRelatedContent(
  spaceId: MaybeRefOrGetter<string | null | undefined>,
  nodeId: MaybeRefOrGetter<string>,
) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const preparing = shallowRef(false);
  const indexStatus = shallowRef<KnowledgeIndexStatus>("idle");

  const query = useQuery(
    computed(() => {
      const space = toValue(spaceId);
      const node = toValue(nodeId);
      return {
        queryKey: SPACE_KNOWLEDGE_QUERY_KEYS.related(space ?? "none", node),
        queryFn: () => listRelatedContent(space!, node),
        enabled: Boolean(space && node),
        staleTime: RELATED_CONTENT_STALE_TIME_MS,
      };
    }),
  );

  function invalidateSpaceRelated(id: string) {
    void queryClient.invalidateQueries({
      queryKey: [...SPACE_KNOWLEDGE_QUERY_KEYS.space(id), "related"],
    });
  }

  watch(
    () => toValue(spaceId),
    (id, _previous, onCleanup) => {
      if (!id) {
        indexStatus.value = "idle";
        return;
      }
      const unsubscribeStatus = subscribeKnowledgeIndexStatus(id, (status) => {
        indexStatus.value = status;
        if (status === "ready" && query.data?.value?.state === "unindexed") {
          invalidateSpaceRelated(id);
        }
      });
      const unsubscribeChanges = subscribeKnowledgeIndexChanges(id, () => {
        invalidateSpaceRelated(id);
      });
      onCleanup(() => {
        unsubscribeStatus();
        unsubscribeChanges();
      });
    },
    { immediate: true },
  );

  async function prepare() {
    const space = toValue(spaceId);
    if (!space || preparing.value) return;
    preparing.value = true;
    try {
      const prepared = await prepareTextEmbedding(t("spaces.search.semantic.preparing"));
      if (prepared && toValue(spaceId) === space) scheduleSpaceKnowledgeIndex(space);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      preparing.value = false;
    }
  }

  return { query, indexStatus, preparing, prepare };
}
