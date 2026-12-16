import Konva from "konva";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import { canvasOverviewLabelled, createCanvasOverviewNode } from "./nodes";
import {
  bucketSignature,
  groupOverviewNodesByTile,
  OVERVIEW_TILE_NODE_THRESHOLD,
  OVERVIEW_TILE_WORLD_SIZE,
  quantizeOverviewTileZoom,
  tileCacheKey,
  type OverviewTileNode,
  type TileOverviewBucket,
} from "./spatial-tile-buckets";

const MAX_CACHED_TILES = 36;
/** 1024px edge = 4 MB RGBA max per tile (4x leaner than 2048px, still crisp at <=1.25x zoom). */
const MAX_TILE_PIXEL_EDGE = 1024;
const MIN_TILE_PIXEL_EDGE = 128;
/** Hard 64 MB RGBA total backing-store budget across all visible tiles to prevent WKWebView canvas OOM. */
const MAX_TOTAL_TILE_PIXELS = 16_777_216;

export { OVERVIEW_TILE_NODE_THRESHOLD, OVERVIEW_TILE_WORLD_SIZE, quantizeOverviewTileZoom };
export type { OverviewTileNode, TileOverviewBucket };

export interface TileOverviewSyncOutcome {
  images: readonly Konva.Image[];
  /** True when `maxBakes` deferred one or more new/dirty tiles to a subsequent animation frame. */
  pendingBakes: boolean;
}

interface CachedTile {
  key: string;
  coordKey: string;
  tileX: number;
  tileY: number;
  zoomBucket: number;
  pixelEdge: number;
  signature: string;
  canvas: HTMLCanvasElement;
  konvaImage: Konva.Image;
}

function coordKeyOf(tileX: number, tileY: number): string {
  return `${tileX}:${tileY}`;
}

function releaseTile(tile: CachedTile) {
  tile.konvaImage.destroy();
  tile.canvas.width = 0;
  tile.canvas.height = 0;
}

function resolveTilePixelEdge(zoomBucket: number, visibleTileCount: number): number {
  const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const desired = Math.round(OVERVIEW_TILE_WORLD_SIZE * zoomBucket * dpr);
  const budgetEdge = Math.floor(Math.sqrt(MAX_TOTAL_TILE_PIXELS / Math.max(1, visibleTileCount)));
  return Math.max(MIN_TILE_PIXEL_EDGE, Math.min(MAX_TILE_PIXEL_EDGE, desired, budgetEdge));
}

/**
 * Spatial world-space tile cache for large overview layers (hundreds to 10,000+ nodes).
 *
 * Groups static overview nodes into quantized-zoom `1024x1024` world tiles backed by
 * memory-budgeted offscreen canvases and one reusable scratch Konva layer, turning O(N)
 * per-frame scene traversal into O(visible tiles) blits with uncreated-first bake priority
 * and stale-zoom fallback so dense Spaces never go blank or blow WKWebView's canvas memory cap.
 */
export class SpatialOverviewTileCache {
  private readonly tiles = new Map<string, CachedTile>();
  private scratchLayer: Konva.Layer | undefined;
  private lastPalette: CanvasPalette | undefined;
  private paletteGeneration = 0;

  sync(
    nodes: readonly OverviewTileNode[],
    palette: CanvasPalette,
    zoom: number,
    maxBakes = Number.POSITIVE_INFINITY,
  ): TileOverviewSyncOutcome {
    const zoomBucket = this.prepareZoomBucket(palette, zoom);
    return this.reconcileBuckets(groupOverviewNodesByTile(nodes, zoomBucket), palette, zoomBucket, maxBakes);
  }

  syncTileBuckets(
    buckets: readonly TileOverviewBucket[],
    palette: CanvasPalette,
    zoom: number,
    maxBakes = Number.POSITIVE_INFINITY,
  ): TileOverviewSyncOutcome {
    const zoomBucket = this.prepareZoomBucket(palette, zoom);
    const keyed = new Map<string, TileOverviewBucket>();
    for (const bucket of buckets) {
      if (bucket.nodes.length === 0) continue;
      keyed.set(tileCacheKey(zoomBucket, bucket.tileX, bucket.tileY), bucket);
    }
    return this.reconcileBuckets(keyed, palette, zoomBucket, maxBakes);
  }

  get size(): number {
    return this.tiles.size;
  }

  clear() {
    for (const tile of this.tiles.values()) releaseTile(tile);
    this.tiles.clear();
    this.scratchLayer?.destroy();
    this.scratchLayer = undefined;
  }

  private prepareZoomBucket(palette: CanvasPalette, zoom: number): number {
    if (this.lastPalette !== palette) {
      this.lastPalette = palette;
      this.paletteGeneration += 1;
    }
    return quantizeOverviewTileZoom(zoom);
  }

  private findStaleZoomFallback(coordKey: string): CachedTile | undefined {
    let best: CachedTile | undefined;
    for (const tile of this.tiles.values()) {
      if (tile.coordKey === coordKey) best = tile;
    }
    return best;
  }

  private reconcileBuckets(
    buckets: ReadonlyMap<string, TileOverviewBucket>,
    palette: CanvasPalette,
    zoomBucket: number,
    maxBakes: number,
  ): TileOverviewSyncOutcome {
    const pixelEdge = resolveTilePixelEdge(zoomBucket, buckets.size);
    const activeKeys = new Set(buckets.keys());
    const fallbackKeys = new Set<string>();
    const uncreated: Array<{ key: string; bucket: TileOverviewBucket; signature: string }> = [];
    const dirtyExisting: Array<{ tile: CachedTile; bucket: TileOverviewBucket; signature: string }> = [];
    const orderedResult = new Map<string, Konva.Image>();

    for (const [key, bucket] of buckets) {
      const signature = `${pixelEdge}:${bucketSignature(bucket.nodes, this.paletteGeneration)}`;
      const existing = this.tiles.get(key);
      if (existing) {
        this.tiles.delete(key);
        this.tiles.set(key, existing);
        orderedResult.set(key, existing.konvaImage);
        if (existing.signature !== signature) {
          dirtyExisting.push({ tile: existing, bucket, signature });
        }
      } else {
        uncreated.push({ key, bucket, signature });
      }
    }

    // Evict inactive tiles before allocating new ones so we stay within WKWebView's canvas budget.
    this.evictOverflow(activeKeys);

    let bakesUsed = 0;
    let pendingBakes = false;

    // Pass 1: Prioritize uncreated visible tiles so blank regions fill in immediately and never
    // starve behind async bitmap updates on already-visible tiles.
    for (const item of uncreated) {
      if (bakesUsed >= maxBakes) {
        pendingBakes = true;
        const fallback = this.findStaleZoomFallback(coordKeyOf(item.bucket.tileX, item.bucket.tileY));
        if (fallback) {
          fallbackKeys.add(fallback.key);
          orderedResult.set(item.key, fallback.konvaImage);
        }
        continue;
      }
      const created = this.createTile(item.bucket, palette, zoomBucket, pixelEdge, item.signature);
      if (!created) {
        pendingBakes = true;
        const fallback = this.findStaleZoomFallback(coordKeyOf(item.bucket.tileX, item.bucket.tileY));
        if (fallback) {
          fallbackKeys.add(fallback.key);
          orderedResult.set(item.key, fallback.konvaImage);
        }
        continue;
      }
      this.tiles.set(created.key, created);
      orderedResult.set(item.key, created.konvaImage);
      bakesUsed += 1;
    }

    // Pass 2: Re-bake dirty existing tiles with any remaining budget.
    for (const item of dirtyExisting) {
      if (bakesUsed >= maxBakes) {
        pendingBakes = true;
        continue;
      }
      if (this.rasterizeTile(item.tile.canvas, item.bucket, palette, zoomBucket, pixelEdge)) {
        item.tile.pixelEdge = pixelEdge;
        item.tile.signature = item.signature;
        bakesUsed += 1;
      } else {
        pendingBakes = true;
      }
    }

    const protectedKeys = fallbackKeys.size ? new Set([...activeKeys, ...fallbackKeys]) : activeKeys;
    this.evictOverflow(protectedKeys);

    const activeImages: Konva.Image[] = [];
    for (const key of buckets.keys()) {
      const image = orderedResult.get(key);
      if (image) activeImages.push(image);
    }
    return { images: activeImages, pendingBakes };
  }

  private createTile(
    bucket: TileOverviewBucket,
    palette: CanvasPalette,
    zoomBucket: number,
    pixelEdge: number,
    signature: string,
  ): CachedTile | undefined {
    const key = tileCacheKey(zoomBucket, bucket.tileX, bucket.tileY);
    const canvas = document.createElement("canvas");
    if (!this.rasterizeTile(canvas, bucket, palette, zoomBucket, pixelEdge)) {
      canvas.width = 0;
      canvas.height = 0;
      return undefined;
    }
    const konvaImage = new Konva.Image({
      x: bucket.tileX * OVERVIEW_TILE_WORLD_SIZE,
      y: bucket.tileY * OVERVIEW_TILE_WORLD_SIZE,
      width: OVERVIEW_TILE_WORLD_SIZE,
      height: OVERVIEW_TILE_WORLD_SIZE,
      image: canvas,
      listening: false,
    });
    return {
      key,
      coordKey: coordKeyOf(bucket.tileX, bucket.tileY),
      tileX: bucket.tileX,
      tileY: bucket.tileY,
      zoomBucket,
      pixelEdge,
      signature,
      canvas,
      konvaImage,
    };
  }

  private evictOverflow(activeKeys: ReadonlySet<string>) {
    for (const [key, tile] of this.tiles) {
      if (this.tiles.size <= MAX_CACHED_TILES) break;
      if (activeKeys.has(key)) continue;
      releaseTile(tile);
      this.tiles.delete(key);
    }
  }

  private acquireScratchLayer(pixelEdge: number): Konva.Layer {
    const layer = this.scratchLayer ?? new Konva.Layer({ listening: false });
    this.scratchLayer = layer;
    layer.destroyChildren();
    const sceneCanvas = layer.getCanvas();
    sceneCanvas.setPixelRatio(1);
    if (sceneCanvas.width !== pixelEdge || sceneCanvas.height !== pixelEdge) {
      sceneCanvas.setSize(pixelEdge, pixelEdge);
    }
    return layer;
  }

  private rasterizeTile(
    canvas: HTMLCanvasElement,
    bucket: TileOverviewBucket,
    palette: CanvasPalette,
    zoomBucket: number,
    pixelEdge: number,
  ): boolean {
    const scale = pixelEdge / OVERVIEW_TILE_WORLD_SIZE;
    if (canvas.width !== pixelEdge || canvas.height !== pixelEdge) {
      canvas.width = pixelEdge;
      canvas.height = pixelEdge;
    }
    const context = canvas.getContext("2d");
    if (!context) return false;
    context.clearRect(0, 0, pixelEdge, pixelEdge);

    const scratchLayer = this.acquireScratchLayer(pixelEdge);
    const group = new Konva.Group({
      x: -bucket.tileX * OVERVIEW_TILE_WORLD_SIZE * scale,
      y: -bucket.tileY * OVERVIEW_TILE_WORLD_SIZE * scale,
      scaleX: scale,
      scaleY: scale,
      listening: false,
    });
    for (const { sceneNode, image, opacity, placeholder } of bucket.nodes) {
      const { frame } = sceneNode.layout;
      const nodeGroup = new Konva.Group({
        x: frame.x,
        y: frame.y,
        rotation: frame.rotation,
        opacity,
        listening: false,
      });
      nodeGroup.add(
        createCanvasOverviewNode({
          sceneNode,
          palette,
          labelled: canvasOverviewLabelled(sceneNode, zoomBucket),
          placeholder: Boolean(placeholder),
          ...(image ? { image } : {}),
        }),
      );
      group.add(nodeGroup);
    }
    scratchLayer.add(group);
    scratchLayer.drawScene();
    context.drawImage(scratchLayer.getNativeCanvasElement(), 0, 0);
    scratchLayer.destroyChildren();
    return true;
  }
}
