import { isString, uniq } from "es-toolkit";

import { openDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import { logDesktopError } from "../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../foundation/errors/error-format";
import { createIpcChannel } from "../../../foundation/ipc/channel";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { CapturedVideoFrame } from "../../../shared/contracts/generated/spaces/CapturedVideoFrame";
import type { PreparedAsset as ImportedSpaceAsset } from "../../../shared/contracts/generated/spaces/PreparedAsset";
import type { PreparedSpaceImport } from "../../../shared/contracts/generated/spaces/PreparedSpaceImport";
import type { KnowledgeLocator } from "../model/knowledge/schema/chunk";
import type { SpaceNodePayload } from "../model/nodes/node-payload";

const refreshByNodeId = new Map<string, Promise<SpaceNodePayload | undefined>>();

export async function chooseSpaceSourcePath(): Promise<string | undefined> {
  const source = await openDesktopFileDialog({ multiple: false, directory: false });
  return isString(source) ? source : undefined;
}

export interface SpaceAssetImportProgress {
  stage: "copying";
  bytesCopied: number;
  totalBytes?: number;
}

export type SpaceImportSourceAccess = "scoped" | "clipboard";

export function prepareSpaceAssetImport(
  sourcePath: string,
  sourceAccess: SpaceImportSourceAccess,
): Promise<PreparedSpaceImport> {
  return invokeCommand("plugin:spaces|stage_asset_import", { sourcePath, sourceAccess });
}

export function copyStagedSpaceAsset(
  jobId: string,
  onProgress: (progress: SpaceAssetImportProgress) => void,
): Promise<ImportedSpaceAsset> {
  const channel = createIpcChannel<SpaceAssetImportProgress>(onProgress);
  return invokeCommand("plugin:spaces|commit_asset_import", { jobId, onProgress: channel });
}

export function cancelSpaceAssetImport(jobId: string): Promise<void> {
  return invokeCommand("plugin:spaces|cancel_asset_import", { jobId });
}

interface DeriveSpaceAssetContentInput {
  spaceId: string;
  nodeId: string;
  jobId: string;
  onPayload: (payload: SpaceNodePayload) => void;
}

export function deriveSpaceAssetContent({
  spaceId,
  nodeId,
  jobId,
  onPayload,
}: DeriveSpaceAssetContentInput): Promise<SpaceNodePayload> {
  const channel = createIpcChannel<SpaceNodePayload>(onPayload);
  return invokeCommand<SpaceNodePayload>("plugin:spaces|enrich_asset", {
    spaceId,
    nodeId,
    jobId,
    onPayload: channel,
  });
}

export function cancelSpaceAssetProcessing(jobId: string): Promise<void> {
  return invokeCommand("plugin:spaces|cancel_asset_enrichment", { jobId });
}

export function refreshSpaceAsset(spaceId: string, nodeId: string): Promise<SpaceNodePayload | undefined> {
  const key = `${spaceId}:${nodeId}`;
  const pending = refreshByNodeId.get(key);
  if (pending) return pending;
  const request = invokeCommand<SpaceNodePayload | null>("plugin:spaces|refresh_asset", { spaceId, nodeId })
    .then((data) => data ?? undefined)
    .finally(() => refreshByNodeId.delete(key));
  refreshByNodeId.set(key, request);
  return request;
}

export function persistSpaceImageBytes(bytes: Uint8Array): Promise<{ path: string; sourceRevision: string }> {
  return invokeCommand("plugin:spaces|save_clipboard_image", { bytes: Array.from(bytes) });
}

export function captureVideoFrameAsset(sourcePath: string, timestampMs: number): Promise<CapturedVideoFrame> {
  return invokeCommand("plugin:spaces|capture_video_frame", {
    sourcePath,
    timestampMs: Math.max(0, Math.round(timestampMs)),
  });
}

export function openSpaceAsset(sourcePath: string): Promise<void> {
  return invokeCommand("plugin:spaces|open_asset", { sourcePath });
}

export function openSpaceAssetAtLocation(sourcePath: string, locator: KnowledgeLocator): Promise<void> {
  const location = externalLocation(locator);
  if (!location) return Promise.reject(new Error("This source location has no document previewer"));
  return invokeCommand("plugin:spaces|open_asset_at_location", { sourcePath, location });
}

function externalLocation(locator: KnowledgeLocator) {
  const location = locator.location;
  if (location.kind === "word") return { kind: "word", quote: locator.quote?.exact };
  if (location.kind === "slides") return { kind: "slides", slide: location.slide };
  if (location.kind === "sheet") return { kind: "sheet", sheet: location.sheet, range: location.range };
  return undefined;
}

export function removeSpaceAsset(sourcePath: string): Promise<void> {
  return removeSpaceAssets([sourcePath]);
}

export function removeSpaceAssets(paths: readonly string[]): Promise<void> {
  const sourcePaths = uniq(paths);
  if (!sourcePaths.length) return Promise.resolve();
  return invokeCommand("plugin:spaces|delete_assets", { sourcePaths });
}

export async function cleanupDeletedSpaceAssets(paths: readonly string[]): Promise<void> {
  if (!paths.length) return;
  try {
    await removeSpaceAssets(paths);
  } catch (error) {
    void logDesktopError(
      `Space data change committed, but local asset cleanup failed: ${formatErrorDiagnostic(error)}`,
    );
  }
}
