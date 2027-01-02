import { useIntervalFn } from "@vueuse/core";
import { computed, onScopeDispose, ref, type Ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { PublishDeliveryChannel } from "../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { PublishDispatchStatus } from "../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishJobUpdate } from "../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { compileDraftAssets } from "./draft-media";
import { buildDispatchPayload } from "./draft-payload";
import type { PlatformDraftState } from "./draft-state";
import type { RichArticleCalloutLabels } from "./formatting/themes";
import {
  applyPublishJobUpdate,
  assertPublishChannelReady,
  collectDispatchBatchOutcomes,
  createEmptyPublishCompanionSnapshot,
  dispatchSinglePublishDraft,
  fetchPublishCompanionSnapshot,
} from "./publish-companion-state";
import {
  copyFormattedPublishDraft,
  exportPublishDraftBundle,
  openPublishComposePage,
} from "./publish-export-actions";
import {
  deletePublishRecord,
  listPublishRecords,
  listenPublishJobUpdates,
  openManagedChromeLogin,
  updatePublishRecordStatus,
} from "./publish-ipc";
import type { SourceInclusionState } from "./source-inclusion";

const openManagedLogin = (platformId: SocialPlatformId) => openManagedChromeLogin({ platformId });

export function usePublishDispatch(options: {
  spaceId: () => string;
  sources: Ref<SourceInclusionState[]>;
  includeCitations: Ref<boolean>;
  citationsHeading: () => string;
  calloutLabels?: () => RichArticleCalloutLabels;
}) {
  const deliveryChannel = ref<PublishDeliveryChannel>("managed_chrome_cdp");
  const userChoseChannel = ref(false);
  const companion = ref(createEmptyPublishCompanionSnapshot());
  const history = ref<PublishRecord[]>([]);
  const liveUpdates = ref<Record<string, PublishJobUpdate>>({});
  const batchRecordIds = ref<string[]>([]);
  const dispatching = ref(false);
  const copying = ref(false);
  const historyLoading = ref(false);

  const batchUpdates = computed<PublishJobUpdate[]>(() =>
    batchRecordIds.value
      .map((id) => liveUpdates.value[id])
      .filter((update): update is PublishJobUpdate => Boolean(update)),
  );
  const latestUpdateByPlatform = computed<Partial<Record<SocialPlatformId, PublishJobUpdate>>>(() => {
    const map: Partial<Record<SocialPlatformId, PublishJobUpdate>> = {};
    for (const update of batchUpdates.value) map[update.platformId] = update;
    return map;
  });

  let disposed = false;
  let pollingActive = true;
  let unlisten: (() => void) | undefined;
  let pendingStart: Promise<void> | undefined;

  const {
    isActive: isPolling,
    pause: stopPolling,
    resume: resumePolling,
  } = useIntervalFn(() => void refreshCompanionStatus(), 10_000, { immediate: false });

  const payloadFor = (draft: PlatformDraftState) =>
    buildDispatchPayload(draft, options.sources.value, {
      includeCitations: options.includeCitations.value,
      citationsHeading: options.citationsHeading(),
      calloutLabels: options.calloutLabels?.(),
    });

  function selectChannel(next: PublishDeliveryChannel) {
    deliveryChannel.value = next;
    userChoseChannel.value = true;
  }

  async function refreshCompanionStatus() {
    const snap = await fetchPublishCompanionSnapshot(companion.value);
    if (disposed) return;
    companion.value = snap;
    if (!userChoseChannel.value) {
      deliveryChannel.value = snap.connected ? "browser_extension" : "managed_chrome_cdp";
    }
  }

  async function refreshHistory(nodeId?: string) {
    const spaceId = options.spaceId();
    if (!spaceId) return;
    historyLoading.value = true;
    try {
      const next = await listPublishRecords({
        spaceId,
        nodeId: nodeId ?? null,
        platformId: null,
        limit: 100,
      });
      if (!disposed) history.value = next;
    } finally {
      if (!disposed) historyLoading.value = false;
    }
  }

  function startPollingIfActive() {
    if (pollingActive && !disposed && !isPolling.value) {
      resumePolling();
    }
  }

  async function startListeners() {
    if (pendingStart) return pendingStart;
    pendingStart = (async () => {
      await refreshCompanionStatus();
      if (disposed) return;
      if (!unlisten) {
        const cleanup = await listenPublishJobUpdates((update) => {
          if (disposed) return;
          liveUpdates.value = { ...liveUpdates.value, [update.recordId]: update };
          const next = applyPublishJobUpdate(history.value, update);
          if (next) history.value = next;
        });
        if (disposed) return cleanup();
        unlisten = cleanup;
      }
      startPollingIfActive();
    })().finally(() => {
      pendingStart = undefined;
    });
    return pendingStart;
  }

  function setPollingActive(active: boolean) {
    if (pollingActive === active) return;
    pollingActive = active;
    if (!active) return stopPolling();
    if (!disposed && unlisten && !isPolling.value) {
      void refreshCompanionStatus();
      startPollingIfActive();
    }
  }

  function stopListeners() {
    unlisten?.();
    unlisten = undefined;
    stopPolling();
  }

  onScopeDispose(() => {
    disposed = true;
    stopListeners();
  });

  async function copyFormattedDraft(draft: PlatformDraftState): Promise<void> {
    if (copying.value) return;
    copying.value = true;
    try {
      await copyFormattedPublishDraft(
        draft,
        payloadFor(draft),
        compileDraftAssets(draft, options.sources.value),
      );
    } finally {
      if (!disposed) copying.value = false;
    }
  }

  const openComposePage = (draft: PlatformDraftState) => openPublishComposePage(draft, payloadFor(draft));

  const exportBundleForDraft = (draft: PlatformDraftState) =>
    exportPublishDraftBundle(draft, payloadFor(draft), compileDraftAssets(draft, options.sources.value));

  async function dispatchDrafts(
    drafts: readonly PlatformDraftState[],
    opts?: { channel?: PublishDeliveryChannel; force?: boolean },
  ) {
    if (dispatching.value) {
      return { succeeded: [], errors: [], actualChannel: opts?.channel ?? deliveryChannel.value };
    }
    await refreshCompanionStatus();
    const channel = opts?.channel ?? deliveryChannel.value;
    if (disposed) return { succeeded: [], errors: [], actualChannel: channel };
    assertPublishChannelReady(channel, companion.value);

    dispatching.value = true;
    try {
      const outcomes = await Promise.allSettled(
        drafts.map((draft) =>
          dispatchSinglePublishDraft({
            spaceId: options.spaceId(),
            draft,
            payload: payloadFor(draft),
            sources: options.sources.value,
            channel,
            force: Boolean(opts?.force),
          }),
        ),
      );
      if (disposed) return { succeeded: [], errors: [], actualChannel: channel };
      const batch = collectDispatchBatchOutcomes(drafts, outcomes, liveUpdates.value, getErrorMessage);
      if (batch.succeeded.length > 0) {
        liveUpdates.value = batch.nextLiveUpdates;
        batchRecordIds.value = batch.dispatchedRecordIds;
        history.value = [...batch.succeeded, ...history.value];
      }
      return { succeeded: batch.succeeded, errors: batch.errors, actualChannel: channel };
    } finally {
      if (!disposed) dispatching.value = false;
    }
  }

  async function markRecordStatus(recordId: string, status: PublishDispatchStatus, externalUrl?: string) {
    const updated = await updatePublishRecordStatus({
      spaceId: options.spaceId(),
      recordId,
      status,
      externalUrl: externalUrl ?? null,
      errorMessage: null,
    });
    history.value = history.value.map((item) => (item.id === updated.id ? updated : item));
    return updated;
  }

  async function removeRecord(recordId: string): Promise<void> {
    await deletePublishRecord(options.spaceId(), recordId);
    history.value = history.value.filter((item) => item.id !== recordId);
    batchRecordIds.value = batchRecordIds.value.filter((id) => id !== recordId);
  }

  const dismissBatch = () => (batchRecordIds.value = []);

  return {
    deliveryChannel,
    companion,
    history,
    liveUpdates,
    batchRecordIds,
    batchUpdates,
    latestUpdateByPlatform,
    dispatching,
    copying,
    historyLoading,
    selectChannel,
    setPollingActive,
    startListeners,
    stopListeners,
    refreshCompanionStatus,
    refreshHistory,
    copyFormattedDraft,
    openComposePage,
    exportBundleForDraft,
    openManagedLogin,
    dispatchDrafts,
    markRecordStatus,
    removeRecord,
    dismissBatch,
  };
}
