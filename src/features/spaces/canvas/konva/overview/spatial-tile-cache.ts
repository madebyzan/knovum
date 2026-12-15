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

const MAX_CACHED_TILES = 24;
const MAX_TILE_PIXEL_EDGE = 2048;

export { OVERVIEW_TILE_NODE_THRESHOLD, OVERVIEW_TILE_WORLD_SIZE, quantizeOverviewTileZoom };
export type { OverviewTileNode, TileOverviewBucket };

export interface TileOverviewSyncOutcome {
  images: readonly Konva.Image[];
  /** True when `maxBakes` deferred one or more new/dirty tiles to a subsequent animation frame. */
  pendingBakes: boolean;
}

interface CachedTile {
  key: string;
  tileX: number;
  tileY: number;
  zoomBucket: number;
  signature: string;
  canvas: HTMLCanvasElement;
  konvaImage: Konva.Image;
}

function releaseTile(tile: CachedTile) {
  tile.konvaImage.destroy();
  tile.canvas.width = 0;
  tile.canvas.height = 0;
}

/**
 * Spatial world-space tile cache for large overview layers (hundreds to 10,000+ nodes).
 *
 * Groups static overview nodes into quantized-zoom `1024x1024` world tiles backed by LRU-bounded
 * offscreen canvases and one reusable scratch Konva layer, turning O(N) per-frame scene traversal
 * into O(visible tiles) blits with optional per-frame bake budgeting for stutter-free panning.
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
      this.clear();
    }
    return quantizeOverviewTileZoom(zoom);
  }

  private reconcileBuckets(
    buckets: ReadonlyMap<string, TileOverviewBucket>,
    palette: CanvasPalette,
    zoomBucket: number,
    maxBakes: number,
  ): TileOverviewSyncOutcome {
    const activeImages: Konva.Image[] = [];
    let bakesUsed = 0;
    let pendingBakes = false;

    for (const [key, bucket] of buckets) {
      const signature = bucketSignature(bucket.nodes, this.paletteGeneration);
      const existing = this.tiles.get(key);
      if (existing) {
        this.tiles.delete(key);
        this.tiles.set(key, existing);
        if (existing.signature !== signature) {
          if (bakesUsed < maxBakes) {
            this.rasterizeTile(existing.canvas, bucket, palette, zoomBucket);
            existing.signature = signature;
            bakesUsed += 1;
          } else {
            pendingBakes = true;
          }
        }
        activeImages.push(existing.konvaImage);
        continue;
      }
      if (bakesUsed >= maxBakes) {
        pendingBakes = true;
        continue;
      }
      const created = this.createTile(bucket, palette, zoomBucket, signature);
      this.tiles.set(created.key, created);
      activeImages.push(created.konvaImage);
      bakesUsed += 1;
    }

    this.evictOverflow(new Set(buckets.keys()));
    return { images: activeImages, pendingBakes };
  }

  private createTile(
    bucket: TileOverviewBucket,
    palette: CanvasPalette,
    zoomBucket: number,
    signature: string,
  ): CachedTile {
    const key = tileCacheKey(zoomBucket, bucket.tileX, bucket.tileY);
    const canvas = document.createElement("canvas");
    this.rasterizeTile(canvas, bucket, palette, zoomBucket);
    const konvaImage = new Konva.Image({
      x: bucket.tileX * OVERVIEW_TILE_WORLD_SIZE,
      y: bucket.tileY * OVERVIEW_TILE_WORLD_SIZE,
      width: OVERVIEW_TILE_WORLD_SIZE,
      height: OVERVIEW_TILE_WORLD_SIZE,
      image: canvas,
      listening: false,
    });
    return { key, tileX: bucket.tileX, tileY: bucket.tileY, zoomBucket, signature, canvas, konvaImage };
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
  ) {
    const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const pixelEdge = Math.max(
      64,
      Math.min(MAX_TILE_PIXEL_EDGE, Math.round(OVERVIEW_TILE_WORLD_SIZE * zoomBucket * dpr)),
    );
    const scale = pixelEdge / OVERVIEW_TILE_WORLD_SIZE;
    if (canvas.width !== pixelEdge || canvas.height !== pixelEdge) {
      canvas.width = pixelEdge;
      canvas.height = pixelEdge;
    }
    const context = canvas.getContext("2d");
    if (!context) return;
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
  }
}
