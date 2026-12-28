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

export function applyPublishJobUpdate(records: readonly PublishRecord[], update: PublishJobUpdate): boolean {
  const existing = records.find((record) => record.id === update.recordId);
  if (!existing) return false;
  existing.status = update.status;
  existing.failureCategory = update.failureCategory;
  existing.diagnostics = update.diagnostics;
  existing.screenshotPath = update.screenshotPath ?? existing.screenshotPath;
  existing.externalUrl = update.externalUrl ?? existing.externalUrl;
  existing.errorMessage = update.errorMessage;
  existing.updatedAt = update.updatedAt;
  return true;
}
