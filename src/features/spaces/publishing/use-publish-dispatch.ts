import { onBeforeUnmount, ref, type Ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { i18n } from "../../../foundation/i18n/instance";
import type { PublishCompanionSnapshot } from "../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishDeliveryChannel } from "../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { PublishDispatchStatus } from "../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishJobUpdate } from "../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { prepareCoverAssetsForPlatform } from "./cover-prep";
import { compileDraftAssets } from "./draft-media";
import { buildDispatchPayload } from "./draft-payload";
import type { PlatformDraftState } from "./draft-state";
import type { RichArticleCalloutLabels } from "./formatting/themes";
import {
  applyPublishJobUpdate,
  createEmptyPublishCompanionSnapshot,
  fetchPublishCompanionSnapshot,
} from "./publish-companion-state";
import {
  copyFormattedPublishDraft,
  exportPublishDraftBundle,
  openPublishComposePage,
} from "./publish-export-actions";
import {
  createPublishDispatch,
  deletePublishRecord,
  listPublishRecords,
  listenPublishJobUpdates,
  openManagedChromeLogin,
  updatePublishRecordStatus,
} from "./publish-ipc";
import { buildRecordSources, type SourceInclusionState } from "./source-inclusion";

const openManagedLogin = (platformId: SocialPlatformId) => openManagedChromeLogin({ platformId });

function assertChannelReady(channel: PublishDeliveryChannel, snap: PublishCompanionSnapshot): void {
  if (channel === "browser_extension" && !snap.connected) {
    throw new Error(i18n.global.t("spaces.publishing.delivery.errors.extensionNotConnected"));
  }
  if (channel === "managed_chrome_cdp" && !snap.managedChromeAvailable) {
    throw new Error(i18n.global.t("spaces.publishing.delivery.errors.managedChromeMissing"));
  }
}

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

  async function startListeners() {
    if (pendingStart) return pendingStart;
    pendingStart = (async () => {
      await refreshCompanionStatus();
      if (disposed) return;
      if (!unlisten) {
        const cleanup = await listenPublishJobUpdates((update) => {
          if (disposed) return;
          liveUpdates.value = { ...liveUpdates.value, [update.recordId]: update };
          applyPublishJobUpdate(history.value, update);
        });
        if (disposed) {
          cleanup();
          return;
        }
        unlisten = cleanup;
      }
      if (!pollHandle && !disposed) {
        pollHandle = setInterval(() => void refreshCompanionStatus(), 10_000);
      }
    })().finally(() => {
      pendingStart = undefined;
    });
    return pendingStart;
  }

  function stopListeners() {
    unlisten?.();
    unlisten = undefined;
    if (pollHandle) {
      clearInterval(pollHandle);
      pollHandle = undefined;
    }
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
    const channel = opts?.channel ?? deliveryChannel.value;
    if (dispatching.value) return { succeeded: [], errors: [], actualChannel: channel };
    assertChannelReady(channel, companion.value);

    const succeeded: PublishRecord[] = [];
    const errors: Array<{ platformId: SocialPlatformId; message: string }> = [];
    dispatching.value = true;
    try {
      const outcomes = await Promise.allSettled(
        drafts.map(async (draft) => {
          const basePayload = payloadFor(draft);
          const compiled = compileDraftAssets(draft, options.sources.value);
          const prepared = await prepareCoverAssetsForPlatform(
            draft.platformId,
            compiled,
            basePayload.coverAssetId,
          );
          return createPublishDispatch({
            spaceId: options.spaceId(),
            platformId: draft.platformId,
            deliveryChannel: channel,
            payload: {
              ...basePayload,
              coverAssetId: prepared.coverAssetId,
              assetIds: prepared.assets.map((asset) => asset.assetId),
            },
            sources: buildRecordSources(options.sources.value),
            approvedAssets: prepared.assets,
            userConfirmedOutbound: true,
            force: Boolean(opts?.force),
          });
        }),
      );
      if (disposed) return { succeeded, errors, actualChannel: channel };
      outcomes.forEach((outcome, index) => {
        if (outcome.status === "fulfilled") {
          const record = outcome.value;
          const bufferedUpdate = liveUpdates.value[record.id];
          if (bufferedUpdate) applyPublishJobUpdate([record], bufferedUpdate);
          succeeded.push(record);
          activeRecordId.value = record.id;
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
