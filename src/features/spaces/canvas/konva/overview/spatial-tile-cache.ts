import Konva from "konva";

import { canvasFrameBounds } from "../../core/canvas-snap-geometry";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasSceneNode } from "../scene/canvas-scene";
import { canvasOverviewLabelled, createCanvasOverviewNode } from "./nodes";

export const OVERVIEW_TILE_WORLD_SIZE = 1024;
export const OVERVIEW_TILE_NODE_THRESHOLD = 64;
const MAX_CACHED_TILES = 48;
const MAX_TILE_PIXEL_EDGE = 1024;
const ZOOM_BUCKETS = [0.0625, 0.125, 0.25, 0.5, 1] as const;

export interface TileOverviewNodeEntry {
  sceneNode: CanvasSceneNode;
  image: ImageBitmap | undefined;
  opacity: number;
}

interface TileBucket {
  tileX: number;
  tileY: number;
  entries: TileOverviewNodeEntry[];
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

const objectIdentityIds = new WeakMap<object, number>();
let nextObjectIdentityId = 1;

function identityOf(value: object | null | undefined): number {
  if (!value) return 0;
  let id = objectIdentityIds.get(value);
  if (id === undefined) {
    id = nextObjectIdentityId++;
    objectIdentityIds.set(value, id);
  }
  return id;
}

export function quantizeOverviewTileZoom(zoom: number): number {
  for (const bucket of ZOOM_BUCKETS) {
    if (zoom <= bucket * 1.25) return bucket;
  }
  return ZOOM_BUCKETS[ZOOM_BUCKETS.length - 1]!;
}

function tileRangeForNode(sceneNode: CanvasSceneNode) {
  const frame = canvasFrameBounds(sceneNode.layout.frame);
  return {
    minX: Math.floor(frame.left / OVERVIEW_TILE_WORLD_SIZE),
    maxX: Math.floor(frame.right / OVERVIEW_TILE_WORLD_SIZE),
    minY: Math.floor(frame.top / OVERVIEW_TILE_WORLD_SIZE),
    maxY: Math.floor(frame.bottom / OVERVIEW_TILE_WORLD_SIZE),
  };
}

function tileKey(zoomBucket: number, tileX: number, tileY: number): string {
  return `${zoomBucket}:${tileX}:${tileY}`;
}

function bucketSignature(entries: readonly TileOverviewNodeEntry[], paletteId: number): string {
  let parts = `${paletteId}`;
  for (const { sceneNode, image, opacity } of entries) {
    const { frame, appearance } = sceneNode.layout;
    parts += `|${sceneNode.node.id}:${identityOf(sceneNode.node)}:${identityOf(appearance)}:${frame.x},${frame.y},${frame.width},${frame.height},${frame.rotation}:${opacity}:${identityOf(image)}`;
  }
  return parts;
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
 * offscreen canvases, turning O(N) per-frame Konva scene traversal into O(visible tiles) blits.
 */
export class SpatialOverviewTileCache {
  private readonly tiles = new Map<string, CachedTile>();
  private lastPalette: CanvasPalette | undefined;
  private paletteGeneration = 0;

  sync(
    entries: readonly TileOverviewNodeEntry[],
    palette: CanvasPalette,
    zoom: number,
  ): readonly Konva.Image[] {
    if (this.lastPalette !== palette) {
      this.lastPalette = palette;
      this.paletteGeneration += 1;
      this.clear();
    }
    const zoomBucket = quantizeOverviewTileZoom(zoom);
    const buckets = new Map<string, TileBucket>();
    for (const entry of entries) {
      const range = tileRangeForNode(entry.sceneNode);
      for (let tileY = range.minY; tileY <= range.maxY; tileY += 1) {
        for (let tileX = range.minX; tileX <= range.maxX; tileX += 1) {
          const key = tileKey(zoomBucket, tileX, tileY);
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = { tileX, tileY, entries: [] };
            buckets.set(key, bucket);
          }
          bucket.entries.push(entry);
        }
      }
    }

    const activeImages: Konva.Image[] = [];
    for (const [key, bucket] of buckets) {
      const signature = bucketSignature(bucket.entries, this.paletteGeneration);
      const existing = this.tiles.get(key);
      if (existing) {
        // Refresh LRU recency.
        this.tiles.delete(key);
        this.tiles.set(key, existing);
        if (existing.signature !== signature) {
          this.rasterizeTile(existing.canvas, bucket, palette, zoomBucket);
          existing.signature = signature;
        }
        activeImages.push(existing.konvaImage);
        continue;
      }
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
      const created: CachedTile = {
        key,
        tileX: bucket.tileX,
        tileY: bucket.tileY,
        zoomBucket,
        signature,
        canvas,
        konvaImage,
      };
      this.tiles.set(key, created);
      activeImages.push(konvaImage);
    }

    this.evictOverflow(new Set(buckets.keys()));
    return activeImages;
  }

  get size(): number {
    return this.tiles.size;
  }

  clear() {
    for (const tile of this.tiles.values()) releaseTile(tile);
    this.tiles.clear();
  }

  private evictOverflow(activeKeys: ReadonlySet<string>) {
    for (const [key, tile] of this.tiles) {
      if (this.tiles.size <= MAX_CACHED_TILES) break;
      if (activeKeys.has(key)) continue;
      releaseTile(tile);
      this.tiles.delete(key);
    }
  }

  private rasterizeTile(
    canvas: HTMLCanvasElement,
    bucket: TileBucket,
    palette: CanvasPalette,
    zoomBucket: number,
  ) {
    const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const pixelEdge = Math.max(
      64,
      Math.min(MAX_TILE_PIXEL_EDGE, Math.round(OVERVIEW_TILE_WORLD_SIZE * zoomBucket * dpr)),
    );
    const scale = pixelEdge / OVERVIEW_TILE_WORLD_SIZE;
    canvas.width = pixelEdge;
    canvas.height = pixelEdge;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, pixelEdge, pixelEdge);

    const scratchLayer = new Konva.Layer({ listening: false });
    const originX = bucket.tileX * OVERVIEW_TILE_WORLD_SIZE;
    const originY = bucket.tileY * OVERVIEW_TILE_WORLD_SIZE;
    const group = new Konva.Group({
      x: -originX * scale,
      y: -originY * scale,
      scaleX: scale,
      scaleY: scale,
      listening: false,
    });
    for (const { sceneNode, image, opacity } of bucket.entries) {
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
          ...(image ? { image } : {}),
        }),
      );
      group.add(nodeGroup);
    }
    scratchLayer.add(group);
    const sceneCanvas = scratchLayer.getCanvas();
    sceneCanvas.setPixelRatio(1);
    sceneCanvas.setSize(pixelEdge, pixelEdge);
    scratchLayer.drawScene();
    context.drawImage(scratchLayer.getNativeCanvasElement(), 0, 0);
    scratchLayer.destroy();
  }
}
