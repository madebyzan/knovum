import type Konva from "konva";

import { canvasFrameBounds, type CanvasBounds } from "../../core/canvas-snap-geometry";
import type { CanvasNodeFrame } from "../../core/schema/document";
import { nearestSortedCanvasSnap, type CanvasSnapAnchor, type CanvasSnapGuide } from "./canvas-snapping";
import {
  appendAxisResizeGuide,
  appendSameSizeGuides,
  projectResizedBounds,
} from "./resize-snap-geometry";

const RESIZE_ACQUIRE_PX = 6;
const RESIZE_RELEASE_PX = 10;

export interface CanvasResizeSnapFeedback {
  guides: readonly CanvasSnapGuide[];
  anchors: readonly CanvasSnapAnchor[];
}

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
  movingBounds?: CanvasBounds | undefined;
  proportional?: boolean | undefined;
  transform?: Konva.Transform | undefined;
  inverseTransform?: Konva.Transform | undefined;
  zoom?: number | undefined;
}

function resolveAnchorSign(axis: "x" | "y", activeAnchor: string): 1 | -1 | 0 {
  const endToken = axis === "x" ? "right" : "bottom";
  const startToken = axis === "x" ? "left" : "top";
  if (activeAnchor.includes(endToken)) return 1;
  if (activeAnchor.includes(startToken)) return -1;
  return 0;
}

function resolveFixedEdgeWorld(
  axis: "x" | "y",
  sign: 1 | -1,
  movingBounds: CanvasBounds | undefined,
  proportional: boolean,
): number | undefined {
  if (proportional || !movingBounds) return undefined;
  if (axis === "x") return sign === 1 ? movingBounds.left : movingBounds.right;
  return sign === 1 ? movingBounds.top : movingBounds.bottom;
}

function resolveSameSizeSnap(options: ResizeSnapCoordinateOptions, sign: 1 | -1): number | undefined {
  const {
    axis,
    index,
    value,
    movingBounds,
    proportional = false,
    transform,
    inverseTransform,
    zoom = 1,
  } = options;
  const fixedEdgeWorld = resolveFixedEdgeWorld(axis, sign, movingBounds, proportional);
  if (fixedEdgeWorld === undefined || !transform) return undefined;
  return magneticSameSizeSnap({
    axis,
    fixedEdgeWorld,
    index,
    sign,
    transform,
    inverseTransform: inverseTransform ?? transform.copy().invert(),
    value,
    zoom,
  });
}

function commitAxisLock(index: CanvasResizeSnapIndex, axis: "x" | "y", snapped: number | undefined) {
  if (snapped !== undefined) index.lock[axis] = snapped;
  else delete index.lock[axis];
  return snapped;
}

export function resizeSnapCoordinate(options: ResizeSnapCoordinateOptions) {
  const { activeAnchor, axis, index, value } = options;
  const sign = resolveAnchorSign(axis, activeAnchor);
  if (sign === 0) return commitAxisLock(index, axis, undefined);
  const held = index.lock[axis];
  if (held !== undefined && Math.abs(held - value) <= RESIZE_RELEASE_PX) return held;
  const targets = axis === "x" ? index.screenX : index.screenY;
  const edgeSnap = nearestSortedCanvasSnap(value, targets, RESIZE_ACQUIRE_PX);
  const sizeSnap = resolveSameSizeSnap(options, sign);
  return commitAxisLock(index, axis, pickCloserCandidate(value, edgeSnap, sizeSnap));
}

function magneticSameSizeSnap(input: {
  axis: "x" | "y";
  fixedEdgeWorld: number;
  index: CanvasResizeSnapIndex;
  sign: 1 | -1;
  transform: Konva.Transform;
  inverseTransform: Konva.Transform;
  value: number;
  zoom: number;
}): number | undefined {
  const { axis, fixedEdgeWorld, index, sign, transform, inverseTransform, value, zoom } = input;
  const worldCoord = inverseTransform.point(axis === "x" ? { x: value, y: 0 } : { x: 0, y: value })[axis];
  const candidateSize = sign * (worldCoord - fixedEdgeWorld);
  if (candidateSize <= 0) return undefined;
  const sizes = axis === "x" ? index.widths : index.heights;
  const matchedSize = nearestSortedCanvasSnap(candidateSize, sizes, RESIZE_ACQUIRE_PX / Math.max(zoom, 0.05));
  if (matchedSize === undefined) return undefined;
  const targetWorld = fixedEdgeWorld + sign * matchedSize;
  const targetScreen = transform.point(
    axis === "x" ? { x: targetWorld, y: 0 } : { x: 0, y: targetWorld },
  )[axis];
  return Math.abs(targetScreen - value) <= RESIZE_ACQUIRE_PX ? targetScreen : undefined;
}

function pickCloserCandidate(
  value: number,
  a: number | undefined,
  b: number | undefined,
): number | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Math.abs(a - value) <= Math.abs(b - value) ? a : b;
}

interface ResizeSnapGuideOptions {
  index: CanvasResizeSnapIndex;
  snapped: { x: number; y: number };
  transform: Konva.Transform;
  inverseTransform?: Konva.Transform | undefined;
  x: number | undefined;
  y: number | undefined;
  activeAnchor?: string | undefined;
  movingBounds?: CanvasBounds | undefined;
  proportional?: boolean | undefined;
  zoom?: number | undefined;
}

export function resizeSnapGuides(options: ResizeSnapGuideOptions): CanvasResizeSnapFeedback {
  const {
    index,
    snapped,
    transform,
    inverseTransform,
    x,
    y,
    activeAnchor,
    movingBounds,
    proportional = false,
    zoom = 1,
  } = options;
  const point = (inverseTransform ?? transform.copy().invert()).point(snapped);
  const effectiveBounds =
    movingBounds && activeAnchor ? projectResizedBounds(movingBounds, activeAnchor, point) : movingBounds;
  const guides: CanvasSnapGuide[] = [];
  const anchors: CanvasSnapAnchor[] = [];
  if (x !== undefined) {
    appendAxisResizeGuide({
      worldCoord: point.x,
      axis: "x",
      index,
      movingBounds: effectiveBounds,
      guides,
      anchors,
    });
  }
  if (y !== undefined) {
    appendAxisResizeGuide({
      worldCoord: point.y,
      axis: "y",
      index,
      movingBounds: effectiveBounds,
      guides,
      anchors,
    });
  }
  if (effectiveBounds && !proportional) {
    appendSameSizeGuides(effectiveBounds, index, zoom, guides);
  }
  return { guides, anchors };
}
