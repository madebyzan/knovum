import { warn as logWarn } from "@tauri-apps/plugin-log";
import pLimit from "p-limit";

import { spaceAssetSource, spaceCanvasOverviewSource } from "../../../assets/node-preview-source";
import { canvasFrameBounds } from "../../core/canvas-snap-geometry";
import type { CanvasBounds } from "../../core/canvas-snap-geometry";
import type { CanvasScene, CanvasSceneNode } from "../scene/canvas-scene";

/** Low-zoom overview decode edge; zoomed-in passive canvas images upgrade to `CONTENT_IMAGE_MAX_EDGE_PX`. */
export const OVERVIEW_IMAGE_MAX_EDGE_PX = 384;
export const CONTENT_IMAGE_MAX_EDGE_PX = 1024;
/**
 * Decoded overview images kept for reuse; the least recently used leaves the cache first.
 * Evicted bitmaps close their GPU backing store as soon as no live overview node references them.
 */
const OVERVIEW_IMAGE_CACHE_SIZE = 160;
const MIN_OVERVIEW_IMAGE_PIXELS = 8;
const MAX_THUMBNAIL_IMAGES = 64;

interface OverviewImageEntry {
  promise: Promise<ImageBitmap>;
  bitmap?: ImageBitmap | undefined;
  refs: number;
  evicted: boolean;
}

const overviewDecodes = pLimit(4);
const entriesByKey = new Map<string, OverviewImageEntry>();
const entryByBitmap = new WeakMap<ImageBitmap, OverviewImageEntry>();

function cacheKey(source: string, maxEdge: number): string {
  return `${maxEdge}:${source}`;
}

function maybeCloseEntry(entry: OverviewImageEntry) {
  if (!entry.evicted || entry.refs > 0 || !entry.bitmap) return;
  entry.bitmap.close();
  entry.bitmap = undefined;
}

/** Releases a caller's hold on an overview bitmap, closing it once evicted and unreferenced. */
export function releaseCanvasOverviewImage(bitmap: ImageBitmap | undefined): void {
  if (!bitmap) return;
  const entry = entryByBitmap.get(bitmap);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  maybeCloseEntry(entry);
}

function retainEntry(entry: OverviewImageEntry): Promise<ImageBitmap> {
  entry.refs += 1;
  return entry.promise.catch((error: unknown) => {
    entry.refs = Math.max(0, entry.refs - 1);
    maybeCloseEntry(entry);
    throw error;
  });
}

/**
 * Returns an already-decoded overview bitmap synchronously without kicking off a new decode,
 * retaining a reference for the caller until `releaseCanvasOverviewImage` is called.
 */
export function peekCanvasOverviewImage(
  source: string,
  maxEdge = OVERVIEW_IMAGE_MAX_EDGE_PX,
): ImageBitmap | undefined {
  const key = cacheKey(source, maxEdge);
  const cached = entriesByKey.get(key);
  if (!cached?.bitmap || cached.bitmap.width === 0 || cached.bitmap.height === 0) return undefined;
  entriesByKey.delete(key);
  entriesByKey.set(key, cached);
  cached.refs += 1;
  return cached.bitmap;
}

/**
 * Decodes an overview image once, downscaled to `maxEdge`, and returns a retained bitmap
 * owned by the caller until `releaseCanvasOverviewImage` is called.
 */
export function loadCanvasOverviewImage(
  source: string,
  maxEdge = OVERVIEW_IMAGE_MAX_EDGE_PX,
): Promise<ImageBitmap> {
  const key = cacheKey(source, maxEdge);
  const cached = entriesByKey.get(key);
  if (cached) {
    entriesByKey.delete(key);
    entriesByKey.set(key, cached);
    return retainEntry(cached);
  }
  const promise = overviewDecodes(() => decodeOverviewImage(source, maxEdge)).then((bitmap) => {
    entry.bitmap = bitmap;
    entryByBitmap.set(bitmap, entry);
    return bitmap;
  });
  const entry: OverviewImageEntry = { promise, refs: 0, evicted: false };
  entriesByKey.set(key, entry);
  entry.promise.catch(() => {
    if (entriesByKey.get(key) === entry) entriesByKey.delete(key);
  });
  for (const [staleKey, staleEntry] of entriesByKey) {
    if (entriesByKey.size <= OVERVIEW_IMAGE_CACHE_SIZE) break;
    entriesByKey.delete(staleKey);
    staleEntry.evicted = true;
    maybeCloseEntry(staleEntry);
  }
  return retainEntry(entry);
}

async function decodeOverviewImage(source: string, maxEdge: number) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = source;
  await image.decode();
  const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight, 1));
  return createImageBitmap(image, {
    resizeWidth: Math.max(1, Math.round(image.naturalWidth * scale)),
    resizeHeight: Math.max(1, Math.round(image.naturalHeight * scale)),
    resizeQuality: "medium",
  });
}

/** The image a node's overview shows, if it has one. */
export function canvasOverviewImageSource({ layout, node }: CanvasSceneNode) {
  return layout.appearance?.background
    ? spaceAssetSource(layout.appearance.background)
    : spaceCanvasOverviewSource(node.data) || undefined;
}

export async function loadCanvasOverviewImages(
  scene: CanvasScene,
  scale: number,
  viewport: Pick<CanvasBounds, "left" | "top" | "right" | "bottom">,
) {
  const candidates = scene.nodes
    .flatMap((sceneNode) => {
      const { frame } = sceneNode.layout;
      const bounds = canvasFrameBounds(frame);
      if (
        bounds.right < viewport.left ||
        bounds.left > viewport.right ||
        bounds.bottom < viewport.top ||
        bounds.top > viewport.bottom
      )
        return [];
      if (frame.width * scale < MIN_OVERVIEW_IMAGE_PIXELS || frame.height * scale < MIN_OVERVIEW_IMAGE_PIXELS)
        return [];
      const source = canvasOverviewImageSource(sceneNode);
      return source ? [{ id: sceneNode.node.id, source, area: frame.width * frame.height }] : [];
    })
    .toSorted((left, right) => right.area - left.area)
    .slice(0, MAX_THUMBNAIL_IMAGES);
  const imageByNodeId = new Map<string, ImageBitmap>();
  let unavailable = 0;
  await Promise.all(
    candidates.map(async (candidate) => {
      try {
        imageByNodeId.set(candidate.id, await loadCanvasOverviewImage(candidate.source));
      } catch {
        unavailable += 1;
      }
    }),
  );
  if (unavailable) {
    void logWarn(`Canvas overview could not load ${unavailable} preview image(s)`);
  }
  return imageByNodeId;
}
