import type Konva from "konva";

import { canvasFrameBounds, type CanvasBounds } from "../../core/canvas-snap-geometry";
import type { CanvasNodeFrame } from "../../core/schema/document";
import { nearestSortedCanvasSnap, type CanvasSnapAnchor, type CanvasSnapGuide } from "./canvas-snapping";

const RESIZE_ACQUIRE_PX = 6;
const RESIZE_RELEASE_PX = 10;
const SIZE_MATCH_OFFSET_PX = 12;

export interface CanvasResizeSnapIndex {
  bounds: readonly CanvasBounds[];
  boxesByX: ReadonlyMap<number, readonly CanvasBounds[]>;
  boxesByY: ReadonlyMap<number, readonly CanvasBounds[]>;
  boxesByWidth: ReadonlyMap<number, readonly CanvasBounds[]>;
  boxesByHeight: ReadonlyMap<number, readonly CanvasBounds[]>;
  x: readonly number[];
  y: readonly number[];
  widths: readonly number[];
  heights: readonly number[];
  screenX: readonly number[];
  screenY: readonly number[];
  lock: { x?: number; y?: number };
}

function addToBucket(map: Map<number, CanvasBounds[]>, key: number, box: CanvasBounds) {
  const list = map.get(key);
  if (list) list.push(box);
  else map.set(key, [box]);
}

export function createCanvasResizeSnapIndex(
  frames: readonly CanvasNodeFrame[],
  transform: Konva.Transform,
): CanvasResizeSnapIndex {
  const bounds = frames.map(canvasFrameBounds);
  const boxesByX = new Map<number, CanvasBounds[]>();
  const boxesByY = new Map<number, CanvasBounds[]>();
  const boxesByWidth = new Map<number, CanvasBounds[]>();
  const boxesByHeight = new Map<number, CanvasBounds[]>();
  for (const box of bounds) {
    addToBucket(boxesByX, box.left, box);
    addToBucket(boxesByX, box.centerX, box);
    addToBucket(boxesByX, box.right, box);
    addToBucket(boxesByY, box.top, box);
    addToBucket(boxesByY, box.centerY, box);
    addToBucket(boxesByY, box.bottom, box);
    addToBucket(boxesByWidth, Math.round(box.width), box);
    addToBucket(boxesByHeight, Math.round(box.height), box);
  }
  const x = [...boxesByX.keys()].toSorted((a, b) => a - b);
  const y = [...boxesByY.keys()].toSorted((a, b) => a - b);
  return {
    bounds,
    boxesByX,
    boxesByY,
    boxesByWidth,
    boxesByHeight,
    x,
    y,
    widths: [...boxesByWidth.keys()].toSorted((a, b) => a - b),
    heights: [...boxesByHeight.keys()].toSorted((a, b) => a - b),
    screenX: x.map((value) => transform.point({ x: value, y: 0 }).x).toSorted((a, b) => a - b),
    screenY: y.map((value) => transform.point({ x: 0, y: value }).y).toSorted((a, b) => a - b),
    lock: {},
  };
}

interface ResizeSnapCoordinateOptions {
  activeAnchor: string;
  axis: "x" | "y";
  index: CanvasResizeSnapIndex;
  value: number;
}

export function resizeSnapCoordinate(options: ResizeSnapCoordinateOptions) {
  const { activeAnchor, axis, index, value } = options;
  const enabled =
    axis === "x"
      ? activeAnchor.includes("left") || activeAnchor.includes("right")
      : activeAnchor.includes("top") || activeAnchor.includes("bottom");
  if (!enabled) {
    delete index.lock[axis];
    return undefined;
  }
  const held = index.lock[axis];
  if (held !== undefined && Math.abs(held - value) <= RESIZE_RELEASE_PX) return held;
  const targets = axis === "x" ? index.screenX : index.screenY;
  const snapped = nearestSortedCanvasSnap(value, targets, RESIZE_ACQUIRE_PX);
  if (snapped !== undefined) index.lock[axis] = snapped;
  else delete index.lock[axis];
  return snapped;
}

interface ResizeSnapGuideOptions {
  index: CanvasResizeSnapIndex;
  snapped: { x: number; y: number };
  transform: Konva.Transform;
  x: number | undefined;
  y: number | undefined;
  movingBounds?: CanvasBounds;
  zoom?: number;
}

export function resizeSnapGuides(options: ResizeSnapGuideOptions): {
  guides: CanvasSnapGuide[];
  anchors: CanvasSnapAnchor[];
} {
  const { index, snapped, transform, x, y, movingBounds, zoom = 1 } = options;
  const point = transform.copy().invert().point(snapped);
  const guides: CanvasSnapGuide[] = [];
  const anchors: CanvasSnapAnchor[] = [];
  if (x !== undefined) {
    appendAxisResizeGuide(point.x, "x", index, movingBounds, guides, anchors);
  }
  if (y !== undefined) {
    appendAxisResizeGuide(point.y, "y", index, movingBounds, guides, anchors);
  }
  if (movingBounds) {
    appendSameSizeGuides(movingBounds, index, zoom, guides);
  }
  return { guides, anchors };
}

function appendAxisResizeGuide(
  worldCoord: number,
  axis: "x" | "y",
  index: CanvasResizeSnapIndex,
  movingBounds: CanvasBounds | undefined,
  guides: CanvasSnapGuide[],
  anchors: CanvasSnapAnchor[],
) {
  const coords = axis === "x" ? index.x : index.y;
  const boxesByCoord = axis === "x" ? index.boxesByX : index.boxesByY;
  const matched = nearestSortedCanvasSnap(worldCoord, coords, 1);
  const boxes = matched !== undefined ? (boxesByCoord.get(matched) ?? []) : [];
  if (!boxes.length && !movingBounds) return;
  let min = movingBounds ? (axis === "x" ? movingBounds.top : movingBounds.left) : Number.POSITIVE_INFINITY;
  let max = movingBounds ? (axis === "x" ? movingBounds.bottom : movingBounds.right) : Number.NEGATIVE_INFINITY;
  for (const box of boxes) {
    const start = axis === "x" ? box.top : box.left;
    const end = axis === "x" ? box.bottom : box.right;
    if (start < min) min = start;
    if (end > max) max = end;
    anchors.push(
      axis === "x" ? { x: worldCoord, y: box.centerY } : { x: box.centerX, y: worldCoord },
    );
  }
  if (movingBounds) {
    anchors.push(
      axis === "x" ? { x: worldCoord, y: movingBounds.centerY } : { x: movingBounds.centerX, y: worldCoord },
    );
  }
  if (min <= max) {
    guides.push({
      kind: "alignment",
      points: axis === "x" ? [worldCoord, min, worldCoord, max] : [min, worldCoord, max, worldCoord],
    });
  }
}

function appendSameSizeGuides(
  moving: CanvasBounds,
  index: CanvasResizeSnapIndex,
  zoom: number,
  guides: CanvasSnapGuide[],
) {
  const offset = SIZE_MATCH_OFFSET_PX / zoom;
  const matchedWidth = nearestSortedCanvasSnap(Math.round(moving.width), index.widths, 1);
  if (matchedWidth !== undefined) {
    const peer = index.boxesByWidth.get(matchedWidth)?.[0];
    if (peer) {
      guides.push(
        { kind: "spacing", points: [moving.left, moving.bottom + offset, moving.right, moving.bottom + offset] },
        { kind: "spacing", points: [peer.left, peer.bottom + offset, peer.right, peer.bottom + offset] },
      );
    }
  }
  const matchedHeight = nearestSortedCanvasSnap(Math.round(moving.height), index.heights, 1);
  if (matchedHeight !== undefined) {
    const peer = index.boxesByHeight.get(matchedHeight)?.[0];
    if (peer) {
      guides.push(
        { kind: "spacing", points: [moving.right + offset, moving.top, moving.right + offset, moving.bottom] },
        { kind: "spacing", points: [peer.right + offset, peer.top, peer.right + offset, peer.bottom] },
      );
    }
  }
}
