import type { PublishCompanionSnapshot } from "../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishJobUpdate } from "../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import { getPublishCompanionStatus } from "./publish-ipc";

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
