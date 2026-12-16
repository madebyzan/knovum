import { error as logError } from "@tauri-apps/plugin-log";
import pLimit from "p-limit";

import { formatErrorDiagnostic } from "../../../../foundation/errors/error-format";
import { cleanupDeletedSpaceAssets, removeSpaceAsset } from "../../assets/asset-operations";
import { saveCanvasThumbnailBlob } from "../../assets/canvas-thumbnail-file";
import type { Space } from "../../model/space";
import type { SpaceState } from "../session-state";
import { updateSpaceThumbnail } from "../space-operations";
import { currentCanvasEditor } from "./editor-session";

const publications = pLimit(1);
const captureBySpaceId = new Map<string, symbol>();
function needsCapture(state: SpaceState, space: Space) {
  return state.thumbnailDirty.value || (!space.thumbnailPath && !captureBySpaceId.has(space.id));
}

export function captureActiveCanvasThumbnail(state: SpaceState, options?: { immediate?: boolean }) {
  void persistActiveCanvasThumbnail(state, Boolean(options?.immediate)).catch((error) =>
    logError(`Failed to update Space thumbnail: ${formatErrorDiagnostic(error)}`),
  );
}

/** Keeps offscreen Konva thumbnail rendering & JPEG readback well past paint frames on WKWebView. */
const IDLE_CAPTURE_DELAY_MS = 350;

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

/**
 * Verifies the singleton Konva canvas editor still displays the exact Space and snapshot that
 * scheduled this capture. Prevents cross-Space thumbnail corruption when switching Spaces while
 * an async capture is pending.
 */
function isTargetStillActive(
  state: SpaceState,
  spaceId: string,
  snapshot: unknown,
  nodes: unknown,
  capture: symbol,
): boolean {
  return (
    captureBySpaceId.get(spaceId) === capture &&
    state.activeSpace.value?.id === spaceId &&
    !state.loading?.value &&
    state.editSnapshot.value === snapshot &&
    state.nodes.value === nodes
  );
}

async function persistActiveCanvasThumbnail(state: SpaceState, immediate: boolean) {
  const target = resolveCaptureTarget(state);
  if (!target) return;
  const { space, editor } = target;
  const capture = Symbol(space.id);
  captureBySpaceId.set(space.id, capture);
  const snapshot = state.editSnapshot.value;
  const nodes = state.nodes.value;
  const updatedAt = space.updatedAt;
  state.thumbnailDirty.value = false;
  let stagedPath: string | undefined;
  try {
    if (!immediate) await waitForIdleThumbnailWindow();
    if (!isTargetStillActive(state, space.id, snapshot, nodes, capture)) {
      if (state.activeSpace.value?.id === space.id) state.thumbnailDirty.value = true;
      return;
    }
    const blob = await editor.captureCanvasOverview();
    // Re-check immediately after async canvas readback: if Space switched mid-capture, discard.
    if (!isTargetStillActive(state, space.id, snapshot, nodes, capture)) {
      if (state.activeSpace.value?.id === space.id) state.thumbnailDirty.value = true;
      return;
    }
    stagedPath = await saveCanvasThumbnailBlob(blob);
    await publications(async () => {
      const current = state.spaces.value.find((candidate) => candidate.id === space.id);
      const changed =
        state.activeSpace.value?.id === space.id &&
        (state.editSnapshot.value !== snapshot || state.nodes.value !== nodes);
      if (changed) state.thumbnailDirty.value = true;
      if (
        !current ||
        changed ||
        current.updatedAt !== updatedAt ||
        captureBySpaceId.get(space.id) !== capture
      ) {
        await removeSpaceAsset(stagedPath!);
        stagedPath = undefined;
        return;
      }
      const obsoletePaths = await updateSpaceThumbnail(space.id, stagedPath!);
      current.thumbnailPath = stagedPath!;
      stagedPath = undefined;
      await cleanupDeletedSpaceAssets(obsoletePaths);
    });
  } catch (error) {
    if (state.activeSpace.value?.id === space.id) state.thumbnailDirty.value = true;
    await removeFailedThumbnail(stagedPath, error);
    throw error;
  } finally {
    if (captureBySpaceId.get(space.id) === capture) captureBySpaceId.delete(space.id);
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
