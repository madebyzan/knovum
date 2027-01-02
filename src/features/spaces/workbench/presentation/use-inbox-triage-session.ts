import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { KnowledgeMatchResponse } from "../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import { toast } from "../../../../shared/ui/toast";
import type { SelectOption } from "../../../../shared/ui/UiSelect.vue";
import { spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import {
  applyInboxTriageMatch,
  createPendingInboxTriageSuggestion,
  retargetInboxTriageSuggestion,
  selectInboxTriageCandidates,
  type InboxTriageSuggestion,
} from "../../model/inbox-triage/triage-suggestions";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { applyInboxTriageBatch, loadInboxTriageTargets } from "../../session/actions/inbox-triage-actions";
import {
  createInboxTriageMatcher,
  type InboxTriageMatcher,
} from "../../session/actions/inbox-triage-matcher";
import { useSpaceStore } from "../../session/space-store";

export function useInboxTriageSession(open: Ref<boolean>) {
  const store = useSpaceStore();
  const { t } = useI18n();

  const loadingDestinations = shallowRef(false);
  const matching = shallowRef(false);
  const filing = shallowRef(false);
  const matchedCount = shallowRef(0);
  const totalCount = shallowRef(0);
  const destinations = shallowRef<readonly QuickCaptureDestination[]>([]);
  const suggestions = ref<InboxTriageSuggestion[]>([]);

  const matchesByNodeId = new Map<string, KnowledgeMatchResponse>();
  const nodeById = new Map<string, SpaceCanvasNode>();
  const indexByNodeId = new Map<string, number>();
  const previewUrlByNodeId = new Map<string, string>();
  let activeMatcher: InboxTriageMatcher | undefined;
  let visibleRange: readonly [number, number] = [0, 12];
  let refreshEpoch = 0;

  const destinationOptions = computed<readonly SelectOption[]>(() =>
    destinations.value.map((destination) => ({ value: destination.spaceId, label: destination.title })),
  );
  const selectableSuggestions = computed(() =>
    suggestions.value.filter((item) => item.targetSpaceId.length > 0),
  );
  const selectedSuggestions = computed(() => selectableSuggestions.value.filter((item) => item.selected));
  const allSelected = computed(
    () =>
      selectableSuggestions.value.length > 0 &&
      selectedSuggestions.value.length === selectableSuggestions.value.length,
  );

  function rebuildIndex() {
    indexByNodeId.clear();
    suggestions.value.forEach((item, index) => indexByNodeId.set(item.nodeId, index));
  }

  function stopMatcher() {
    activeMatcher?.cancel();
    activeMatcher = undefined;
    matching.value = false;
  }

  function setVisibleRange(startIndex: number, endIndex: number) {
    visibleRange = [startIndex, endIndex];
    activeMatcher?.setVisibleRange(startIndex, endIndex);
  }

  function startProgressiveMatching(
    epoch: number,
    inboxSpaceId: string,
    candidates: readonly SpaceCanvasNode[],
    targetSpaces: readonly QuickCaptureDestination[],
  ) {
    const targetSpaceIds = targetSpaces.map((item) => item.spaceId);
    matching.value = candidates.length > 0;
    matchedCount.value = 0;
    totalCount.value = candidates.length;

    const matcher = createInboxTriageMatcher({
      nodes: candidates,
      targetSpaceIds,
      onMatch(nodeId, response) {
        if (epoch !== refreshEpoch) return;
        matchesByNodeId.set(nodeId, response);
        const index = indexByNodeId.get(nodeId);
        const node = nodeById.get(nodeId);
        const current = index === undefined ? undefined : suggestions.value[index];
        if (index === undefined || !node || !current) return;
        suggestions.value[index] = applyInboxTriageMatch(current, {
          node,
          matchResponse: response,
          destinations: targetSpaces,
          inboxSpaceId,
        });
      },
      onError(nodeId) {
        if (epoch !== refreshEpoch) return;
        const index = indexByNodeId.get(nodeId);
        const current = index === undefined ? undefined : suggestions.value[index];
        if (index === undefined || !current) return;
        suggestions.value[index] = { ...current, matchState: "failed" };
      },
      onProgress(count) {
        if (epoch === refreshEpoch) matchedCount.value = count;
      },
      onComplete() {
        if (epoch === refreshEpoch) matching.value = false;
      },
    });
    matcher.setVisibleRange(visibleRange[0], visibleRange[1]);
    activeMatcher = matcher;
  }

  function initializeCandidates(
    targetSpaces: readonly QuickCaptureDestination[],
  ): readonly SpaceCanvasNode[] {
    destinations.value = targetSpaces;
    matchesByNodeId.clear();
    nodeById.clear();
    previewUrlByNodeId.clear();

    const defaultDestination = targetSpaces[0];
    if (!defaultDestination) {
      suggestions.value = [];
      rebuildIndex();
      return [];
    }

    const candidates = selectInboxTriageCandidates(store.nodes);
    for (const node of candidates) {
      nodeById.set(node.id, node);
      previewUrlByNodeId.set(node.id, spaceCanvasOverviewSource(node.data));
    }
    suggestions.value = candidates.map((node) => createPendingInboxTriageSuggestion(node));
    rebuildIndex();
    return candidates;
  }

  function isActiveRefresh(epoch: number, requestedSpaceId: string | undefined): boolean {
    return epoch === refreshEpoch && open.value && store.activeSpaceId === requestedSpaceId;
  }

  async function refresh() {
    if (filing.value) return;
    stopMatcher();
    const epoch = ++refreshEpoch;
    const requestedSpaceId = store.activeSpaceId;
    loadingDestinations.value = true;
    try {
      const targetSpaces = await loadInboxTriageTargets(store);
      if (!isActiveRefresh(epoch, requestedSpaceId)) return;

      const candidates = initializeCandidates(targetSpaces);
      if (requestedSpaceId && candidates.length) {
        startProgressiveMatching(epoch, requestedSpaceId, candidates, targetSpaces);
      }
    } catch (caught) {
      if (epoch !== refreshEpoch || !open.value) return;
      toast.error(t("spaces.inboxTriage.loadFailed"), { description: getErrorMessage(caught) });
    } finally {
      if (epoch === refreshEpoch) loadingDestinations.value = false;
    }
  }

  watch(
    open,
    (visible) => {
      if (visible) {
        void refresh();
      } else {
        refreshEpoch += 1;
        stopMatcher();
        loadingDestinations.value = false;
      }
    },
    { immediate: true },
  );
  onScopeDispose(stopMatcher);

  function updateSuggestion(nodeId: string, updater: (s: InboxTriageSuggestion) => InboxTriageSuggestion) {
    const index = indexByNodeId.get(nodeId);
    const current = index === undefined ? undefined : suggestions.value[index];
    if (index === undefined || !current) return;
    suggestions.value[index] = updater(current);
  }

  function setTargetSpace(nodeId: string, nextSpaceId: string) {
    updateSuggestion(nodeId, (suggestion) =>
      retargetInboxTriageSuggestion(suggestion, nextSpaceId, destinations.value, matchesByNodeId.get(nodeId)),
    );
  }

  function setSelected(nodeId: string, selected: boolean) {
    updateSuggestion(nodeId, (s) => (s.targetSpaceId ? { ...s, selected, manuallyOverridden: true } : s));
  }

  function setAllSelected(selected: boolean) {
    suggestions.value = suggestions.value.map((s) =>
      s.targetSpaceId ? { ...s, selected, manuallyOverridden: true } : s,
    );
  }

  function setAttachRelation(nodeId: string, shouldAttachRelation: boolean) {
    updateSuggestion(nodeId, (suggestion) => ({ ...suggestion, shouldAttachRelation }));
  }

  function previewUrlFor(nodeId: string): string {
    return previewUrlByNodeId.get(nodeId) ?? "";
  }

  async function fileSuggestions(targetSuggestions: readonly InboxTriageSuggestion[]) {
    const readySuggestions = targetSuggestions.filter((suggestion) => suggestion.targetSpaceId.length > 0);
    if (!readySuggestions.length || filing.value) return;
    filing.value = true;
    try {
      const outcome = await applyInboxTriageBatch(store, readySuggestions);
      if (outcome.filedNodeIds.length > 0) {
        const filedIds = new Set(outcome.filedNodeIds);
        activeMatcher?.skip(filedIds);
        suggestions.value = suggestions.value.filter((item) => !filedIds.has(item.nodeId));
        rebuildIndex();
        const filedCount = outcome.filedNodeIds.length;
        toast.success(t("spaces.inboxTriage.filedCount", { count: filedCount }, filedCount));
      }
      if (outcome.failedCount > 0) {
        toast.error(t("spaces.inboxTriage.fileFailed"), {
          description: getErrorMessage(outcome.firstError),
        });
      }
      if (!suggestions.value.length && outcome.failedCount === 0) {
        stopMatcher();
        open.value = false;
      }
    } finally {
      filing.value = false;
    }
  }

  return {
    loadingDestinations,
    matching,
    matchedCount,
    totalCount,
    filing,
    destinations,
    destinationOptions,
    suggestions,
    selectableSuggestions,
    selectedSuggestions,
    allSelected,
    previewUrlFor,
    setVisibleRange,
    refresh,
    setTargetSpace,
    setSelected,
    setAllSelected,
    setAttachRelation,
    fileSuggestions,
  };
}
