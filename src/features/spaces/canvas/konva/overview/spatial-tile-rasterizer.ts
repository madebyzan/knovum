import { clamp } from "es-toolkit";
import Konva from "konva";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import { canvasOverviewLabelled, createCanvasOverviewNode } from "./nodes";
import { OVERVIEW_TILE_WORLD_SIZE, type TileOverviewBucket } from "./spatial-tile-buckets";

/** 1024px edge = 4 MB RGBA max per tile (4x leaner than 2048px, still crisp at <=1.25x zoom). */
const MAX_TILE_PIXEL_EDGE = 1024;
const MIN_TILE_PIXEL_EDGE = 128;
/** Hard 64 MB RGBA total backing-store budget across all visible tiles to prevent WKWebView canvas OOM. */
const MAX_TOTAL_TILE_PIXELS = 16_777_216;

export interface TileOverviewSyncOutcome {
  images: readonly Konva.Image[];
  /** True when `maxBakes` deferred one or more new/dirty tiles to a subsequent animation frame. */
  pendingBakes: boolean;
}

export interface CachedTile {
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

export interface CreateTileInput {
  bucket: TileOverviewBucket;
  palette: CanvasPalette;
  zoomBucket: number;
  pixelEdge: number;
  signature: string;
}

export function tileCoordKey(scope: string, tileX: number, tileY: number): string {
  return scope ? `${scope}:${tileX}:${tileY}` : `${tileX}:${tileY}`;
}

export function releaseCachedTile(tile: CachedTile) {
  tile.konvaImage.destroy();
  tile.canvas.width = 0;
  tile.canvas.height = 0;
}

interface RasterizeTileParams {
  canvas: HTMLCanvasElement;
  scratchLayer: Konva.Layer;
  bucket: TileOverviewBucket;
  palette: CanvasPalette;
  zoomBucket: number;
  pixelEdge: number;
}

function quantizePowerOfTwoEdge(edge: number): number {
  if (edge >= MAX_TILE_PIXEL_EDGE) return MAX_TILE_PIXEL_EDGE;
  if (edge >= 512) return 512;
  if (edge >= 256) return 256;
  return MIN_TILE_PIXEL_EDGE;
}

export function resolveTilePixelEdge(
  zoomBucket: number,
  visibleTileCount: number,
  previousEdge?: number,
): number {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  const desired = Math.round(OVERVIEW_TILE_WORLD_SIZE * zoomBucket * dpr);
  const count = Math.max(1, visibleTileCount);
  const budgetEdge = quantizePowerOfTwoEdge(Math.floor(Math.sqrt(MAX_TOTAL_TILE_PIXELS / count)));
  const target = clamp(Math.min(desired, budgetEdge), MIN_TILE_PIXEL_EDGE, MAX_TILE_PIXEL_EDGE);
  // Hysteresis band prevents oscillating between 512px and 1024px (invalidating every visible tile)
  // when panning back and forth across a power-of-two visible-tile boundary (e.g. 16 <-> 17 tiles).
  if (previousEdge !== undefined && target > previousEdge) {
    const capacityAtTarget = Math.floor(MAX_TOTAL_TILE_PIXELS / (target * target));
    if (count > Math.floor(capacityAtTarget * 0.75)) {
      return Math.min(previousEdge, desired);
    }
  }
  return target;
}

export function prepareScratchLayer(existing: Konva.Layer | undefined, pixelEdge: number): Konva.Layer {
  const layer = existing ?? new Konva.Layer({ listening: false });
  layer.destroyChildren();
  const sceneCanvas = layer.getCanvas();
  sceneCanvas.setPixelRatio(1);
  if (sceneCanvas.width !== pixelEdge || sceneCanvas.height !== pixelEdge) {
    sceneCanvas.setSize(pixelEdge, pixelEdge);
  }
  return layer;
}

export function rasterizeOverviewTile(params: RasterizeTileParams): boolean {
  const { canvas, scratchLayer, bucket, palette, zoomBucket, pixelEdge } = params;
  const scale = pixelEdge / OVERVIEW_TILE_WORLD_SIZE;
  if (canvas.width !== pixelEdge || canvas.height !== pixelEdge) {
    canvas.width = pixelEdge;
    canvas.height = pixelEdge;
  }
  const context = canvas.getContext("2d");
  if (!context) return false;
  context.clearRect(0, 0, pixelEdge, pixelEdge);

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
