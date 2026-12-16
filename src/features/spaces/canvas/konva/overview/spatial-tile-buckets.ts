import { canvasFrameBounds } from "../../core/canvas-snap-geometry";
import type { CanvasSceneNode } from "../scene/canvas-scene";
import { canvasFocusNodeOpacity } from "../scene/focus-dimming";
import { canvasOverviewImageSource } from "./assets";

export const OVERVIEW_TILE_WORLD_SIZE = 1024;
export const OVERVIEW_TILE_NODE_THRESHOLD = 64;
const ZOOM_BUCKETS = [0.0625, 0.125, 0.25, 0.5, 1] as const;

export interface OverviewTileNode {
  sceneNode: CanvasSceneNode;
  image: ImageBitmap | undefined;
  opacity: number;
  placeholder?: boolean;
}

export interface TileOverviewBucket {
  tileX: number;
  tileY: number;
  nodes: OverviewTileNode[];
}

interface WorldTileBucket {
  tileX: number;
  tileY: number;
  nodes: readonly CanvasSceneNode[];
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

function worldTileCoordKey(tileX: number, tileY: number): string {
  return `${tileX}:${tileY}`;
}

export function tileCacheKey(zoomBucket: number, tileX: number, tileY: number, scope = ""): string {
  return scope ? `${scope}:${zoomBucket}:${tileX}:${tileY}` : `${zoomBucket}:${tileX}:${tileY}`;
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

/**
 * Partitions all scene nodes into stable `1024x1024` world-space tile buckets once per scene change.
 * Panning across a tile therefore never alters which static nodes belong to that tile.
 */
export function buildSceneTileIndex(nodes: readonly CanvasSceneNode[]): ReadonlyMap<string, WorldTileBucket> {
  const index = new Map<string, { tileX: number; tileY: number; nodes: CanvasSceneNode[] }>();
  for (const sceneNode of nodes) {
    const range = tileRangeForNode(sceneNode);
    for (let tileY = range.minY; tileY <= range.maxY; tileY += 1) {
      for (let tileX = range.minX; tileX <= range.maxX; tileX += 1) {
        const key = worldTileCoordKey(tileX, tileY);
        let bucket = index.get(key);
        if (!bucket) {
          bucket = { tileX, tileY, nodes: [] };
          index.set(key, bucket);
        }
        bucket.nodes.push(sceneNode);
      }
    }
  }
  return index;
}

function collectTouchedTileKeys(nodes: readonly CanvasSceneNode[]): Set<string> {
  const keys = new Set<string>();
  for (const sceneNode of nodes) {
    const range = tileRangeForNode(sceneNode);
    for (let tileY = range.minY; tileY <= range.maxY; tileY += 1) {
      for (let tileX = range.minX; tileX <= range.maxX; tileX += 1) {
        keys.add(worldTileCoordKey(tileX, tileY));
      }
    }
  }
  return keys;
}

export function groupOverviewNodesByTile(
  nodes: readonly OverviewTileNode[],
  zoomBucket: number,
  scope = "",
): Map<string, TileOverviewBucket> {
  const buckets = new Map<string, TileOverviewBucket>();
  for (const node of nodes) {
    const range = tileRangeForNode(node.sceneNode);
    for (let tileY = range.minY; tileY <= range.maxY; tileY += 1) {
      for (let tileX = range.minX; tileX <= range.maxX; tileX += 1) {
        const key = tileCacheKey(zoomBucket, tileX, tileY, scope);
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = { tileX, tileY, nodes: [] };
          buckets.set(key, bucket);
        }
        bucket.nodes.push(node);
      }
    }
  }
  return buckets;
}

export function bucketSignature(nodes: readonly OverviewTileNode[], paletteId: number): string {
  let parts = `${paletteId}`;
  for (const { sceneNode, image, opacity, placeholder } of nodes) {
    const { frame, appearance } = sceneNode.layout;
    parts += `|${sceneNode.node.id}:${identityOf(sceneNode.node)}:${identityOf(appearance)}:${frame.x},${frame.y},${frame.width},${frame.height},${frame.rotation}:${opacity}:${placeholder ? 1 : 0}:${identityOf(image)}`;
  }
  return parts;
}

export function buildVisibleSceneTileBuckets(params: {
  visibleNodes: readonly CanvasSceneNode[];
  tileIndex: ReadonlyMap<string, WorldTileBucket>;
  excludedIds: ReadonlySet<string>;
  placeholderIds?: ReadonlySet<string> | undefined;
  domRequiredIds?: ReadonlySet<string> | undefined;
  focusIds: ReadonlySet<string>;
  selectedIds: ReadonlySet<string>;
  activeIds: Set<string>;
  resolveImage: (nodeId: string, source: string | undefined) => ImageBitmap | undefined;
}): TileOverviewBucket[] {
  const buckets: TileOverviewBucket[] = [];
  for (const key of collectTouchedTileKeys(params.visibleNodes)) {
    const worldBucket = params.tileIndex.get(key);
    if (!worldBucket) continue;
    const nodes: OverviewTileNode[] = [];
    for (const sceneNode of worldBucket.nodes) {
      const nodeId = sceneNode.node.id;
      if (params.excludedIds.has(nodeId)) continue;
      params.activeIds.add(nodeId);
      const opacity = canvasFocusNodeOpacity(nodeId, params.focusIds, params.selectedIds);
      if (params.focusIds.size > 0 && opacity === 1) continue;
      // Cards scheduled to mount as real DOM cards on Frame 1+ render a calm surface skeleton
      // instead of approximate Konva text, eliminating the "fake text -> real Markdown" double
      // render on Space entry while keeping overview (<50%) and native Konva media cards crisp.
      const placeholder = Boolean(params.placeholderIds?.has(nodeId));
      nodes.push({
        sceneNode,
        image: placeholder ? undefined : params.resolveImage(nodeId, canvasOverviewImageSource(sceneNode)),
        opacity,
        placeholder,
      });
    }
    if (nodes.length > 0) buckets.push({ tileX: worldBucket.tileX, tileY: worldBucket.tileY, nodes });
  }
  return buckets;
}
