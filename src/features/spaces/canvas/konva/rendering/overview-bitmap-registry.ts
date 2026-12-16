import { warn as logWarn } from "@tauri-apps/plugin-log";
import { useThrottleFn } from "@vueuse/core";

import {
  loadCanvasOverviewImage,
  OVERVIEW_IMAGE_MAX_EDGE_PX,
  peekCanvasOverviewImage,
  releaseCanvasOverviewImage,
} from "../overview/assets";

/** Coalesces rapid ImageBitmap decode completions into bounded layer refreshes instead of 1-per-image re-bakes. */
const BITMAP_REFRESH_INTERVAL_MS = 64;

interface RetainedOverviewBitmap {
  source: string;
  maxEdge: number;
  bitmap: ImageBitmap | undefined;
  loading: boolean;
}

/**
 * Owns per-node retained `ImageBitmap` references for one overview layer.
 *
 * While panning (`allowDecode = false`), returns already-decoded bitmaps synchronously from the
 * shared cache and defers new image decodes until the gesture settles. Completed decodes coalesce
 * into a single throttled redraw so batches of arriving thumbnails never trigger back-to-back tile
 * rasterizations.
 */
export function createOverviewBitmapRegistry(options: { isPanning(): boolean; onCoalescedArrival(): void }) {
  const byNodeId = new Map<string, RetainedOverviewBitmap>();
  let disposed = false;

  const scheduleRefresh = useThrottleFn(
    () => {
      if (disposed || options.isPanning()) return;
      options.onCoalescedArrival();
    },
    BITMAP_REFRESH_INTERVAL_MS,
    true,
    false,
  );

  function release(nodeId: string) {
    const existing = byNodeId.get(nodeId);
    if (!existing) return;
    releaseCanvasOverviewImage(existing.bitmap);
    byNodeId.delete(nodeId);
  }

  function startDecode(nodeId: string, source: string, maxEdge: number) {
    const previous = byNodeId.get(nodeId)?.bitmap;
    byNodeId.set(nodeId, { source, maxEdge, bitmap: previous, loading: true });
    void loadCanvasOverviewImage(source, maxEdge)
      .then((bitmap) => {
        const current = byNodeId.get(nodeId);
        if (
          disposed ||
          current?.source !== source ||
          current.maxEdge !== maxEdge ||
          bitmap.width === 0 ||
          bitmap.height === 0
        ) {
          releaseCanvasOverviewImage(bitmap);
          return undefined;
        }
        releaseCanvasOverviewImage(current.bitmap);
        current.bitmap = bitmap;
        current.loading = false;
        if (!options.isPanning()) scheduleRefresh();
        return undefined;
      })
      .catch((error: unknown) => {
        const current = byNodeId.get(nodeId);
        if (current?.source === source && current.maxEdge === maxEdge) current.loading = false;
        void logWarn(`Canvas overview could not load a preview image: ${String(error)}`);
      });
  }

  function resolve(
    nodeId: string,
    source: string | undefined,
    { allowDecode, maxEdge = OVERVIEW_IMAGE_MAX_EDGE_PX }: { allowDecode: boolean; maxEdge?: number },
  ): ImageBitmap | undefined {
    if (!source) {
      release(nodeId);
      return undefined;
    }
    const existing = byNodeId.get(nodeId);
    if (existing?.source === source) {
      if (existing.maxEdge === maxEdge) {
        if (existing.bitmap) return existing.bitmap;
        if (existing.loading || !allowDecode) return undefined;
      }
    } else if (existing) {
      release(nodeId);
    }
    const cached = peekCanvasOverviewImage(source, maxEdge);
    if (cached) {
      releaseCanvasOverviewImage(existing?.bitmap);
      byNodeId.set(nodeId, { source, maxEdge, bitmap: cached, loading: false });
      return cached;
    }
    if (!allowDecode) return existing?.source === source ? existing.bitmap : undefined;
    startDecode(nodeId, source, maxEdge);
    return existing?.source === source ? existing.bitmap : undefined;
  }

  function prune(activeIds: ReadonlySet<string>) {
    for (const [nodeId, retained] of byNodeId) {
      if (activeIds.has(nodeId)) continue;
      releaseCanvasOverviewImage(retained.bitmap);
      byNodeId.delete(nodeId);
    }
  }

  function dispose() {
    disposed = true;
    for (const retained of byNodeId.values()) releaseCanvasOverviewImage(retained.bitmap);
    byNodeId.clear();
  }

  return { resolve, prune, dispose };
}
