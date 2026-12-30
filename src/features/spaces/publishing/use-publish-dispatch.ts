import { onBeforeUnmount, ref, type Ref } from "vue";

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
  const activeRecordId = ref<string | null>(null);
  const dispatching = ref(false);
  const copying = ref(false);
  const historyLoading = ref(false);

  let disposed = false;
  let pollingActive = true;
  let unlisten: (() => void) | undefined;
  let pendingStart: Promise<void> | undefined;
  let pollHandle: ReturnType<typeof setInterval> | undefined;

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

  function stopPolling() {
    if (!pollHandle) return;
    clearInterval(pollHandle);
    pollHandle = undefined;
  }

  function startPollingIfActive() {
    if (pollingActive && !disposed && !pollHandle) {
      pollHandle = setInterval(() => void refreshCompanionStatus(), 10_000);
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
    if (!disposed && unlisten && !pollHandle) {
      void refreshCompanionStatus();
      startPollingIfActive();
    }
  }

  function stopListeners() {
    unlisten?.();
    unlisten = undefined;
    stopPolling();
  }

  onBeforeUnmount(() => {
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

    const succeeded: PublishRecord[] = [];
    const errors: Array<{ platformId: SocialPlatformId; message: string }> = [];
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
      if (disposed) return { succeeded, errors, actualChannel: channel };
      outcomes.forEach((outcome, index) => {
        if (outcome.status === "fulfilled") {
          const record = outcome.value;
          const buffered = liveUpdates.value[record.id];
          const merged = buffered ? (applyPublishJobUpdate([record], buffered)?.[0] ?? record) : record;
          succeeded.push(merged);
          activeRecordId.value = merged.id;
        } else {
          errors.push({ platformId: drafts[index]!.platformId, message: getErrorMessage(outcome.reason) });
        }
      });
      if (succeeded.length > 0) history.value = [...succeeded, ...history.value];
    } finally {
      if (!disposed) dispatching.value = false;
    }
    return { succeeded, errors, actualChannel: channel };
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
    if (activeRecordId.value === recordId) activeRecordId.value = null;
  }

  return {
    deliveryChannel,
    companion,
    history,
    liveUpdates,
    activeRecordId,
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
  };
}
