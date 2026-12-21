import { computed, ref, shallowRef, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { KnowledgeMatchResponse } from "../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import type { SelectOption } from "../../../../shared/ui/UiSelect.vue";
import { spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import {
  retargetInboxTriageSuggestion,
  selectInboxTriageCandidates,
  type InboxTriageSuggestion,
} from "../../model/inbox-triage/triage-suggestions";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import {
  applyInboxTriageBatch,
  loadInboxTriageSuggestions,
} from "../../session/actions/inbox-triage-actions";
import { useSpaceStore } from "../../session/space-store";

interface InboxTriageCandidate {
  readonly nodeId: string;
  readonly nodeTitle: string;
  readonly nodeKind: SpaceCanvasNode["data"]["kind"];
  readonly previewUrl: string;
}

export function useInboxTriageSession(open: Ref<boolean>) {
  const store = useSpaceStore();
  const { t } = useI18n();

  const loading = shallowRef(false);
  const filing = shallowRef(false);
  const destinations = ref<QuickCaptureDestination[]>([]);
  const suggestions = ref<InboxTriageSuggestion[]>([]);
  const matchesByNodeId = shallowRef<ReadonlyMap<string, KnowledgeMatchResponse>>(new Map());
  let refreshEpoch = 0;

  const previewEntries = computed<readonly InboxTriageCandidate[]>(() =>
    selectInboxTriageCandidates(store.nodes).map((node) => ({
      nodeId: node.id,
      nodeTitle: node.data.title.trim() || node.id,
      nodeKind: node.data.kind,
      previewUrl: spaceCanvasOverviewSource(node.data),
    })),
  );

  const previewUrlByNodeId = computed<ReadonlyMap<string, string>>(
    () => new Map(previewEntries.value.map((entry) => [entry.nodeId, entry.previewUrl])),
  );

  const destinationOptions = computed<readonly SelectOption[]>(() =>
    destinations.value.map((destination) => ({
      value: destination.spaceId,
      label: destination.title,
    })),
  );
  const selectedSuggestions = computed(() => suggestions.value.filter((item) => item.selected));
  const allSelected = computed(
    () => suggestions.value.length > 0 && selectedSuggestions.value.length === suggestions.value.length,
  );

  async function refresh() {
    if (filing.value) return;
    const epoch = ++refreshEpoch;
    const requestedSpaceId = store.activeSpaceId;
    loading.value = true;
    try {
      const plan = await loadInboxTriageSuggestions(store);
      if (epoch !== refreshEpoch || !open.value || store.activeSpaceId !== requestedSpaceId) return;
      destinations.value = [...plan.destinations];
      suggestions.value = [...plan.suggestions];
      matchesByNodeId.value = plan.matchesByNodeId;
    } catch (caught) {
      if (epoch !== refreshEpoch || !open.value) return;
      toast.error(t("spaces.inboxTriage.loadFailed"), { description: getErrorMessage(caught) });
    } finally {
      if (epoch === refreshEpoch) loading.value = false;
    }
  }

  watch(
    open,
    (visible) => {
      if (visible) {
        void refresh();
      } else {
        refreshEpoch += 1;
        loading.value = false;
      }
    },
    { immediate: true },
  );

  function setTargetSpace(nodeId: string, nextSpaceId: string) {
    suggestions.value = suggestions.value.map((item) =>
      item.nodeId === nodeId
        ? retargetInboxTriageSuggestion(
            item,
            nextSpaceId,
            destinations.value,
            matchesByNodeId.value.get(nodeId),
          )
        : item,
    );
  }

  function setSelected(nodeId: string, selected: boolean) {
    suggestions.value = suggestions.value.map((item) =>
      item.nodeId === nodeId ? { ...item, selected } : item,
    );
  }

  function setAllSelected(selected: boolean) {
    suggestions.value = suggestions.value.map((item) => ({ ...item, selected }));
  }

  function setAttachRelation(nodeId: string, attachRelation: boolean) {
    suggestions.value = suggestions.value.map((item) =>
      item.nodeId === nodeId ? { ...item, attachRelation } : item,
    );
  }

  async function fileItems(items: readonly InboxTriageSuggestion[]) {
    if (!items.length || filing.value) return;
    filing.value = true;
    try {
      const outcome = await applyInboxTriageBatch(store, items);
      if (outcome.filedNodeIds.length > 0) {
        const filedIds = new Set(outcome.filedNodeIds);
        suggestions.value = suggestions.value.filter((item) => !filedIds.has(item.nodeId));
        const filedCount = outcome.filedNodeIds.length;
        toast.success(t("spaces.inboxTriage.filedCount", { count: filedCount }, filedCount));
      }
      if (outcome.failedCount > 0) {
        toast.error(t("spaces.inboxTriage.fileFailed"), {
          description: getErrorMessage(outcome.firstError),
        });
      }
      if (!suggestions.value.length && outcome.failedCount === 0) {
        open.value = false;
      }
    } finally {
      filing.value = false;
    }
  }

  return {
    loading,
    filing,
    destinations,
    destinationOptions,
    previewEntries,
    previewUrlByNodeId,
    suggestions,
    selectedSuggestions,
    allSelected,
    refresh,
    setTargetSpace,
    setSelected,
    setAllSelected,
    setAttachRelation,
    fileItems,
  };
}
