import { onBeforeUnmount, ref, type Ref } from "vue";

import { writeDesktopClipboardHtml, writeDesktopClipboardText } from "../../../foundation/desktop/clipboard";
import { openDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import { openExternalUrl } from "../../../foundation/desktop/opener";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { PublishCompanionSnapshot } from "../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishDeliveryChannel } from "../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { PublishDispatchStatus } from "../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishJobUpdate } from "../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { getPlatformSpec } from "./destinations/catalog";
import { buildDispatchPayload, compileDraftAssets, type PlatformDraftState } from "./draft-state";
import {
  createPublishDispatch,
  deletePublishRecord,
  exportPublishBundle,
  getPublishCompanionStatus,
  listPublishRecords,
  listenPublishJobUpdates,
  updatePublishRecordStatus,
} from "./publish-ipc";
import { buildRecordSources, type SourceInclusionState } from "./source-inclusion";

export function usePublishDispatch(options: {
  spaceId: () => string;
  sources: Ref<SourceInclusionState[]>;
  includeCitations: Ref<boolean>;
  citationsHeading: () => string;
}) {
  const deliveryChannel = ref<PublishDeliveryChannel>("clipboard_and_open");
  const companion = ref<PublishCompanionSnapshot>({
    connected: false,
    lastHeartbeatAt: null,
    activeClientName: null,
    extensionVersion: null,
    pendingJobCount: 0,
  });
  const history = ref<PublishRecord[]>([]);
  const liveUpdates = ref<Record<string, PublishJobUpdate>>({});
  const dispatching = ref(false);
  const historyLoading = ref(false);

  let unlisten: (() => void) | undefined;
  let pollHandle: ReturnType<typeof setInterval> | undefined;

  function payloadFor(draft: PlatformDraftState) {
    return buildDispatchPayload(
      draft,
      options.sources.value,
      options.includeCitations.value,
      options.citationsHeading(),
    );
  }

  async function refreshCompanionStatus() {
    try {
      companion.value = await getPublishCompanionStatus();
    } catch {
      // Keep previous snapshot when unavailable.
    }
  }

  async function refreshHistory(nodeId?: string) {
    const spaceId = options.spaceId();
    if (!spaceId) return;
    historyLoading.value = true;
    try {
      history.value = await listPublishRecords({
        spaceId,
        nodeId: nodeId ?? null,
        platformId: null,
        limit: 100,
      });
    } finally {
      historyLoading.value = false;
    }
  }

  async function startListeners() {
    await refreshCompanionStatus();
    if (!unlisten) {
      unlisten = await listenPublishJobUpdates((update) => {
        liveUpdates.value = { ...liveUpdates.value, [update.recordId]: update };
        const existing = history.value.find((record) => record.id === update.recordId);
        if (existing) {
          existing.status = update.status;
          existing.externalUrl = update.externalUrl ?? existing.externalUrl;
          existing.errorMessage = update.errorMessage;
          existing.updatedAt = update.updatedAt;
        }
      });
    }
    if (!pollHandle) {
      pollHandle = setInterval(() => void refreshCompanionStatus(), 10_000);
    }
  }

  function stopListeners() {
    unlisten?.();
    unlisten = undefined;
    if (pollHandle) {
      clearInterval(pollHandle);
      pollHandle = undefined;
    }
  }

  onBeforeUnmount(stopListeners);

  async function copyFormattedDraft(draft: PlatformDraftState): Promise<void> {
    const spec = getPlatformSpec(draft.platformId);
    const payload = payloadFor(draft);
    if (spec.richFormat === "inline_html") {
      await writeDesktopClipboardHtml(payload.bodyHtml, payload.plainText);
      return;
    }
    if (spec.richFormat === "markdown") {
      const fullMd = payload.title ? `# ${payload.title}\n\n${payload.bodyMarkdown}` : payload.bodyMarkdown;
      await writeDesktopClipboardText(fullMd);
      return;
    }
    const text =
      spec.supportsThread && payload.threadItems.length > 0
        ? payload.threadItems.map((seg) => seg.text).join("\n\n---\n\n")
        : payload.title
          ? `${payload.title}\n\n${payload.plainText}`
          : payload.plainText;
    await writeDesktopClipboardText(text);
  }

  async function openComposePage(draft: PlatformDraftState): Promise<void> {
    const spec = getPlatformSpec(draft.platformId);
    const payload = payloadFor(draft);
    const url = spec.buildWebIntentUrl
      ? spec.buildWebIntentUrl({
          title: payload.title,
          plainText: payload.plainText,
          ...(payload.subreddit ? { subreddit: payload.subreddit } : {}),
        })
      : spec.composeUrl;
    await openExternalUrl(url);
  }

  async function exportBundleForDraft(draft: PlatformDraftState): Promise<string | null> {
    const selected = await openDesktopFileDialog({ directory: true, multiple: false });
    const dir = typeof selected === "string" ? selected : null;
    if (!dir) return null;
    return exportPublishBundle({
      destinationDir: dir,
      platformId: draft.platformId,
      payload: payloadFor(draft),
      approvedAssets: compileDraftAssets(draft, options.sources.value),
    });
  }

  async function dispatchSingleDraft(
    draft: PlatformDraftState,
    channel: PublishDeliveryChannel,
  ): Promise<PublishRecord> {
    if (channel === "clipboard_and_open") {
      await copyFormattedDraft(draft);
      await openComposePage(draft);
    }
    return createPublishDispatch({
      spaceId: options.spaceId(),
      platformId: draft.platformId,
      deliveryChannel: channel,
      payload: payloadFor(draft),
      sources: buildRecordSources(options.sources.value),
      approvedAssets: compileDraftAssets(draft, options.sources.value),
      userConfirmedOutbound: true,
    });
  }

  async function dispatchDrafts(
    drafts: readonly PlatformDraftState[],
    channelOverride?: PublishDeliveryChannel,
  ): Promise<{
    succeeded: PublishRecord[];
    errors: Array<{ platformId: SocialPlatformId; message: string }>;
    actualChannel: PublishDeliveryChannel;
    fellBackToClipboard: boolean;
  }> {
    const requested = channelOverride ?? deliveryChannel.value;
    const fellBackToClipboard = requested === "browser_extension" && !companion.value.connected;
    const channel: PublishDeliveryChannel = fellBackToClipboard ? "clipboard_and_open" : requested;
    const succeeded: PublishRecord[] = [];
    const errors: Array<{ platformId: SocialPlatformId; message: string }> = [];

    dispatching.value = true;
    try {
      const outcomes = await Promise.allSettled(drafts.map((draft) => dispatchSingleDraft(draft, channel)));
      outcomes.forEach((outcome, index) => {
        if (outcome.status === "fulfilled") succeeded.push(outcome.value);
        else errors.push({ platformId: drafts[index]!.platformId, message: getErrorMessage(outcome.reason) });
      });
      if (succeeded.length > 0) history.value = [...succeeded, ...history.value];
    } finally {
      dispatching.value = false;
    }
    return { succeeded, errors, actualChannel: channel, fellBackToClipboard };
  }

  async function markRecordStatus(
    recordId: string,
    status: PublishDispatchStatus,
    externalUrl?: string,
  ): Promise<PublishRecord> {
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
  }

  return {
    deliveryChannel,
    companion,
    history,
    liveUpdates,
    dispatching,
    historyLoading,
    startListeners,
    stopListeners,
    refreshCompanionStatus,
    refreshHistory,
    copyFormattedDraft,
    openComposePage,
    exportBundleForDraft,
    dispatchDrafts,
    markRecordStatus,
    removeRecord,
  };
}
