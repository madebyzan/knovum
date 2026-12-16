import Konva from "konva";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import {
  bucketSignature,
  groupOverviewNodesByTile,
  OVERVIEW_TILE_WORLD_SIZE,
  quantizeOverviewTileZoom,
  tileCacheKey,
  type OverviewTileNode,
  type TileOverviewBucket,
} from "./spatial-tile-buckets";
import {
  prepareScratchLayer,
  rasterizeOverviewTile,
  resolveTilePixelEdge,
} from "./spatial-tile-rasterizer";

const MAX_CACHED_TILES = 36;

interface TileOverviewSyncOutcome {
  images: readonly Konva.Image[];
  /** True when `maxBakes` deferred one or more new/dirty tiles to a subsequent animation frame. */
  pendingBakes: boolean;
}

interface CachedTile {
  key: string;
  scope: string;
  coordKey: string;
  tileX: number;
  tileY: number;
  zoomBucket: number;
  pixelEdge: number;
  signature: string;
  canvas: HTMLCanvasElement;
  konvaImage: Konva.Image;
}

interface CreateTileInput {
  bucket: TileOverviewBucket;
  palette: CanvasPalette;
  zoomBucket: number;
  pixelEdge: number;
  signature: string;
}

function coordKeyOf(scope: string, tileX: number, tileY: number): string {
  return scope ? `${scope}:${tileX}:${tileY}` : `${tileX}:${tileY}`;
}

function releaseTile(tile: CachedTile) {
  tile.konvaImage.destroy();
  tile.canvas.width = 0;
  tile.canvas.height = 0;
}

/**
 * Spatial world-space tile cache for large overview layers (hundreds to 10,000+ nodes).
 *
 * Groups static overview nodes into quantized-zoom `1024x1024` world tiles backed by
 * memory-budgeted offscreen canvases and one reusable scratch Konva layer, turning O(N)
 * per-frame scene traversal into O(visible tiles) blits with uncreated-first bake priority
 * and stale-zoom fallback so dense Spaces never go blank or blow WKWebView's canvas memory cap.
 *
 * Tiles are namespaced by `scope` (`spaceId`), so switching Spaces keeps recently visited
 * Spaces' baked tiles warm within the single bounded 36-tile LRU for instant 0ms return blits.
 */
export class SpatialOverviewTileCache {
  private readonly tiles = new Map<string, CachedTile>();
  private scope = "";
  private scratchLayer: Konva.Layer | undefined;
  private lastPalette: CanvasPalette | undefined;
  private paletteGeneration = 0;
  private lastPixelEdge: number | undefined;

  setScope(scope: string) {
    this.scope = scope;
  }

  sync(
    nodes: readonly OverviewTileNode[],
    palette: CanvasPalette,
    zoom: number,
    maxBakes = Number.POSITIVE_INFINITY,
  ): TileOverviewSyncOutcome {
    const zoomBucket = this.prepareZoomBucket(palette, zoom);
    return this.reconcileBuckets(
      groupOverviewNodesByTile(nodes, zoomBucket, this.scope),
      palette,
      zoomBucket,
      maxBakes,
    );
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
      keyed.set(tileCacheKey(zoomBucket, bucket.tileX, bucket.tileY, this.scope), bucket);
    }
    return this.reconcileBuckets(keyed, palette, zoomBucket, maxBakes);
  }

  get size(): number {
    return this.tiles.size;
  }

  clearCurrentScope() {
    for (const [key, tile] of this.tiles) {
      if (tile.scope !== this.scope) continue;
      releaseTile(tile);
      this.tiles.delete(key);
    }
  }

  clear() {
    for (const tile of this.tiles.values()) releaseTile(tile);
    this.tiles.clear();
    if (this.scratchLayer) {
      const nativeCanvas = this.scratchLayer.getNativeCanvasElement();
      nativeCanvas.width = 0;
      nativeCanvas.height = 0;
      this.scratchLayer.destroy();
      this.scratchLayer = undefined;
    }
    this.lastPixelEdge = undefined;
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

  private attachFallback(
    key: string,
    bucket: TileOverviewBucket,
    fallbackKeys: Set<string>,
    orderedResult: Map<string, Konva.Image>,
  ) {
    const fallback = this.findStaleZoomFallback(coordKeyOf(this.scope, bucket.tileX, bucket.tileY));
    if (!fallback) return;
    fallbackKeys.add(fallback.key);
    orderedResult.set(key, fallback.konvaImage);
  }

  private classifyBuckets(buckets: ReadonlyMap<string, TileOverviewBucket>, pixelEdge: number) {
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
        if (existing.signature !== signature) dirtyExisting.push({ tile: existing, bucket, signature });
      } else {
        uncreated.push({ key, bucket, signature });
      }
    }
    return { uncreated, dirtyExisting, orderedResult };
  }

  private rebakeDirtyTiles(
    dirtyExisting: ReadonlyArray<{ tile: CachedTile; bucket: TileOverviewBucket; signature: string }>,
    budget: { used: number; max: number; pending: boolean },
    context: { palette: CanvasPalette; zoomBucket: number; pixelEdge: number },
  ) {
    for (const item of dirtyExisting) {
      if (budget.used >= budget.max) {
        budget.pending = true;
        continue;
      }
      const scratchLayer = (this.scratchLayer = prepareScratchLayer(this.scratchLayer, context.pixelEdge));
      const baked = rasterizeOverviewTile({
        canvas: item.tile.canvas,
        scratchLayer,
        bucket: item.bucket,
        palette: context.palette,
        zoomBucket: context.zoomBucket,
        pixelEdge: context.pixelEdge,
      });
      if (baked) {
        item.tile.pixelEdge = context.pixelEdge;
        item.tile.signature = item.signature;
        budget.used += 1;
      } else {
        budget.pending = true;
      }
    }
  }

  private reconcileBuckets(
    buckets: ReadonlyMap<string, TileOverviewBucket>,
    palette: CanvasPalette,
    zoomBucket: number,
    maxBakes: number,
  ): TileOverviewSyncOutcome {
    const pixelEdge = resolveTilePixelEdge(zoomBucket, buckets.size, this.lastPixelEdge);
    this.lastPixelEdge = pixelEdge;
    const activeKeys = new Set(buckets.keys());
    const fallbackKeys = new Set<string>();
    const { uncreated, dirtyExisting, orderedResult } = this.classifyBuckets(buckets, pixelEdge);

    const budget = { used: 0, max: maxBakes, pending: false };
    for (const item of uncreated) {
      const created =
        budget.used < budget.max
          ? this.createTile({
              bucket: item.bucket,
              palette,
              zoomBucket,
              pixelEdge,
              signature: item.signature,
            })
          : undefined;
      if (!created) {
        budget.pending = true;
        this.attachFallback(item.key, item.bucket, fallbackKeys, orderedResult);
        continue;
      }
      this.tiles.set(created.key, created);
      orderedResult.set(item.key, created.konvaImage);
      budget.used += 1;
    }

    this.rebakeDirtyTiles(dirtyExisting, budget, { palette, zoomBucket, pixelEdge });
    const protectedKeys = fallbackKeys.size ? new Set([...activeKeys, ...fallbackKeys]) : activeKeys;
    this.evictOverflow(protectedKeys);

    const activeImages: Konva.Image[] = [];
    for (const key of buckets.keys()) {
      const image = orderedResult.get(key);
      if (image) activeImages.push(image);
    }
    return { images: activeImages, pendingBakes: budget.pending };
  }

  private createTile(input: CreateTileInput): CachedTile | undefined {
    const { bucket, palette, zoomBucket, pixelEdge, signature } = input;
    const key = tileCacheKey(zoomBucket, bucket.tileX, bucket.tileY, this.scope);
    const canvas = document.createElement("canvas");
    const scratchLayer = (this.scratchLayer = prepareScratchLayer(this.scratchLayer, pixelEdge));
    if (!rasterizeOverviewTile({ canvas, scratchLayer, bucket, palette, zoomBucket, pixelEdge })) {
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
      scope: this.scope,
      coordKey: coordKeyOf(this.scope, bucket.tileX, bucket.tileY),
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
}
