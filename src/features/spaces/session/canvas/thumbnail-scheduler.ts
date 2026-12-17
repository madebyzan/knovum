import pLimit from "p-limit";

import { logDesktopError } from "../../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../../foundation/errors/error-format";
import { cleanupDeletedSpaceAssets, removeSpaceAsset } from "../../assets/asset-operations";
import { saveCanvasThumbnailBlob } from "../../assets/canvas-thumbnail-file";
import type { Space } from "../../model/space";
import type { SpaceState } from "../session-state";
import { updateSpaceThumbnail } from "../space-operations";
import { currentCanvasEditor } from "./editor-session";

interface CaptureTargetSnapshot {
  spaceId: string;
  updatedAt: number;
  snapshot: unknown;
  nodes: unknown;
  capture: symbol;
}

const publications = pLimit(1);
const captureBySpaceId = new Map<string, symbol>();
/** Keeps offscreen Konva thumbnail rendering & JPEG readback well past paint frames on WKWebView. */
const IDLE_CAPTURE_DELAY_MS = 350;

function needsCapture(state: SpaceState, space: Space) {
  return state.thumbnailDirty.value || (!space.thumbnailPath && !captureBySpaceId.has(space.id));
}

export function captureActiveCanvasThumbnail(state: SpaceState, options?: { immediate?: boolean }) {
  void persistActiveCanvasThumbnail(state, Boolean(options?.immediate)).catch((error) =>
    logDesktopError(`Failed to update Space thumbnail: ${formatErrorDiagnostic(error)}`),
  );
}

function waitForIdleThumbnailWindow(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(() => {
      if (typeof globalThis.requestIdleCallback === "function") {
        globalThis.requestIdleCallback(() => resolve(), { timeout: 250 });
        return;
      }
      resolve();
    }, IDLE_CAPTURE_DELAY_MS);
  });
}

function resolveCaptureTarget(state: SpaceState) {
  const space = state.activeSpace.value;
  if (!space || state.loading?.value || !needsCapture(state, space)) return undefined;
  if (!state.spaces.value.some((candidate) => candidate.id === space.id)) return undefined;
  const editor = currentCanvasEditor();
  return editor ? { space, editor } : undefined;
}

function isTargetStillActive(state: SpaceState, target: CaptureTargetSnapshot): boolean {
  return (
    captureBySpaceId.get(target.spaceId) === target.capture &&
    state.activeSpace.value?.id === target.spaceId &&
    !state.loading?.value &&
    state.editSnapshot.value === target.snapshot &&
    state.nodes.value === target.nodes
  );
}

function markDirtyIfStillActiveSpace(state: SpaceState, spaceId: string) {
  if (state.activeSpace.value?.id === spaceId) state.thumbnailDirty.value = true;
}

async function captureVerifiedOverviewBlob(
  state: SpaceState,
  editor: NonNullable<ReturnType<typeof currentCanvasEditor>>,
  target: CaptureTargetSnapshot,
  immediate: boolean,
): Promise<Blob | undefined> {
  if (!immediate) await waitForIdleThumbnailWindow();
  if (!isTargetStillActive(state, target)) {
    markDirtyIfStillActiveSpace(state, target.spaceId);
    return undefined;
  }
  const blob = await editor.captureCanvasOverview();
  if (!isTargetStillActive(state, target)) {
    markDirtyIfStillActiveSpace(state, target.spaceId);
    return undefined;
  }
  return blob;
}

async function publishStagedThumbnail(
  state: SpaceState,
  target: CaptureTargetSnapshot,
  stagedPath: string,
): Promise<string[] | undefined> {
  const current = state.spaces.value.find((candidate) => candidate.id === target.spaceId);
  const changed =
    state.activeSpace.value?.id === target.spaceId &&
    (state.editSnapshot.value !== target.snapshot || state.nodes.value !== target.nodes);
  if (changed) state.thumbnailDirty.value = true;
  if (
    !current ||
    changed ||
    current.updatedAt !== target.updatedAt ||
    captureBySpaceId.get(target.spaceId) !== target.capture
  ) {
    await removeSpaceAsset(stagedPath);
    return undefined;
  }
  const obsoletePaths = await updateSpaceThumbnail(target.spaceId, stagedPath);
  current.thumbnailPath = stagedPath;
  return obsoletePaths;
}

async function persistActiveCanvasThumbnail(state: SpaceState, immediate: boolean) {
  const resolved = resolveCaptureTarget(state);
  if (!resolved) return;
  const { space, editor } = resolved;
  const target: CaptureTargetSnapshot = {
    spaceId: space.id,
    updatedAt: space.updatedAt,
    snapshot: state.editSnapshot.value,
    nodes: state.nodes.value,
    capture: Symbol(space.id),
  };
  captureBySpaceId.set(space.id, target.capture);
  state.thumbnailDirty.value = false;
  let stagedPath: string | undefined;
  try {
    const blob = await captureVerifiedOverviewBlob(state, editor, target, immediate);
    if (!blob) return;
    stagedPath = await saveCanvasThumbnailBlob(blob);
    const pathToPublish = stagedPath;
    let obsoletePaths: string[] | undefined;
    await publications(async () => {
      obsoletePaths = await publishStagedThumbnail(state, target, pathToPublish);
      stagedPath = undefined;
    });
    if (obsoletePaths?.length) await cleanupDeletedSpaceAssets(obsoletePaths);
  } catch (error) {
    markDirtyIfStillActiveSpace(state, space.id);
    await removeFailedThumbnail(stagedPath, error);
    throw error;
  } finally {
    if (captureBySpaceId.get(space.id) === target.capture) captureBySpaceId.delete(space.id);
  }
}

async function removeFailedThumbnail(stagedPath: string | undefined, error: unknown) {
  if (!stagedPath) return;
  try {
    await removeSpaceAsset(stagedPath);
  } catch (cleanupError) {
    throw new AggregateError(
      [error, cleanupError],
      "Space thumbnail update failed and its staged asset could not be removed",
      { cause: error },
    );
  }
}
