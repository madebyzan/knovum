import { i18n } from "../../../foundation/i18n/instance";
import type { PublishCompanionSnapshot } from "../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishDeliveryChannel } from "../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { PublishDispatchPayload } from "../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { PublishJobUpdate } from "../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import { prepareCoverAssetsForPlatform } from "./cover-prep";
import { compileDraftAssets } from "./draft-media";
import type { PlatformDraftState } from "./draft-state";
import { createPublishDispatch, getPublishCompanionStatus } from "./publish-ipc";
import { isPublishStatusTerminal } from "./publish-labels";
import { buildRecordSources, type SourceInclusionState } from "./source-inclusion";

export function assertPublishChannelReady(
  channel: PublishDeliveryChannel,
  snap: PublishCompanionSnapshot,
): void {
  if (channel === "browser_extension" && !snap.connected) {
    throw new Error(i18n.global.t("spaces.publishing.delivery.errors.extensionNotConnected"));
  }
  if (channel === "managed_chrome_cdp" && !snap.managedChromeAvailable) {
    throw new Error(i18n.global.t("spaces.publishing.delivery.errors.managedChromeMissing"));
  }
}

export async function dispatchSinglePublishDraft(input: {
  spaceId: string;
  draft: PlatformDraftState;
  payload: PublishDispatchPayload;
  sources: readonly SourceInclusionState[];
  channel: PublishDeliveryChannel;
  force: boolean;
}): Promise<PublishRecord> {
  const prepared = await prepareCoverAssetsForPlatform(
    input.draft.platformId,
    compileDraftAssets(input.draft, input.sources),
    input.payload.coverAssetId,
  );
  return createPublishDispatch({
    spaceId: input.spaceId,
    platformId: input.draft.platformId,
    deliveryChannel: input.channel,
    payload: {
      ...input.payload,
      coverAssetId: prepared.coverAssetId,
      assetIds: prepared.assets.map((asset) => asset.assetId),
    },
    sources: buildRecordSources(input.sources),
    approvedAssets: prepared.assets,
    userConfirmedOutbound: true,
    force: input.force,
  });
}

export function createEmptyPublishCompanionSnapshot(): PublishCompanionSnapshot {
  return {
    connected: false,
    lastHeartbeatAt: null,
    activeClientName: null,
    extensionVersion: null,
    pendingJobCount: 0,
    managedChromeAvailable: false,
    managedChromePath: null,
  };
}

export async function fetchPublishCompanionSnapshot(
  fallback: PublishCompanionSnapshot,
): Promise<PublishCompanionSnapshot> {
  try {
    return await getPublishCompanionStatus();
  } catch {
    return fallback;
  }
}

function recordToInitialJobUpdate(record: PublishRecord): PublishJobUpdate {
  return {
    recordId: record.id,
    spaceId: record.spaceId,
    platformId: record.platformId,
    deliveryChannel: record.deliveryChannel,
    status: record.status,
    failureCategory: record.failureCategory,
    diagnostics: record.diagnostics,
    screenshotPath: record.screenshotPath,
    stepMessage: null,
    externalUrl: record.externalUrl,
    errorMessage: record.errorMessage,
    updatedAt: record.updatedAt,
  };
}

export function collectDispatchBatchOutcomes(
  drafts: readonly PlatformDraftState[],
  outcomes: readonly PromiseSettledResult<PublishRecord>[],
  existingUpdates: Record<string, PublishJobUpdate>,
  formatError: (reason: unknown) => string,
) {
  const succeeded: PublishRecord[] = [];
  const errors: Array<{ platformId: PlatformDraftState["platformId"]; message: string }> = [];
  const dispatchedRecordIds: string[] = [];
  const nextLiveUpdates = { ...existingUpdates };
  outcomes.forEach((outcome, index) => {
    if (outcome.status === "fulfilled") {
      const record = outcome.value;
      const buffered = nextLiveUpdates[record.id];
      const merged = buffered ? (applyPublishJobUpdate([record], buffered)?.[0] ?? record) : record;
      if (!buffered) nextLiveUpdates[record.id] = recordToInitialJobUpdate(merged);
      succeeded.push(merged);
      dispatchedRecordIds.push(merged.id);
    } else {
      errors.push({ platformId: drafts[index]!.platformId, message: formatError(outcome.reason) });
    }
  });
  return { succeeded, errors, dispatchedRecordIds, nextLiveUpdates };
}

export function applyPublishJobUpdate(
  records: readonly PublishRecord[],
  update: PublishJobUpdate,
): PublishRecord[] | null {
  const index = records.findIndex((record) => record.id === update.recordId);
  if (index === -1) return null;
  const existing = records[index]!;
  const updated: PublishRecord = {
    ...existing,
    status: update.status,
    failureCategory: update.failureCategory,
    diagnostics: update.diagnostics,
    screenshotPath: update.screenshotPath ?? existing.screenshotPath,
    externalUrl: update.externalUrl ?? existing.externalUrl,
    errorMessage: update.errorMessage,
    updatedAt: update.updatedAt,
    publishedAt:
      update.status === "published" && !existing.publishedAt ? update.updatedAt : existing.publishedAt,
  };
  return records.with(index, updated);
}

export type PublishCenterStatusFilter = "all" | "published" | "scheduled" | "pending" | "failed" | "drift";

const AUTO_SYNC_COOLDOWN_MS = 15 * 60 * 1000;

export function matchesPublishStatusFilter(
  record: PublishRecord,
  filter: PublishCenterStatusFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "drift") return record.hasSourceDrift;
  if (filter === "pending") {
    return (
      !isPublishStatusTerminal(record.status) ||
      record.status === "ready_to_publish" ||
      record.status === "partial_filled"
    );
  }
  return record.status === filter;
}

export function matchesPublishSearchQuery(record: PublishRecord, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  return [record.payload.title, record.spaceTitle ?? "", ...record.sources.map((s) => s.sourceTitle)]
    .join(" ")
    .toLowerCase()
    .includes(normalizedQuery);
}

export function isWithinPublishAutoSyncCooldown(
  lastSyncedByScope: ReadonlyMap<string, number>,
  allScopesKey: string,
  scopeKey: string,
  nowMs: number,
): boolean {
  const last = Math.max(lastSyncedByScope.get(allScopesKey) ?? 0, lastSyncedByScope.get(scopeKey) ?? 0);
  return nowMs - last < AUTO_SYNC_COOLDOWN_MS;
}
