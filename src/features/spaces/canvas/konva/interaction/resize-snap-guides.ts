import type Konva from "konva";

import { canvasFrameBounds, type CanvasBounds } from "../../core/canvas-snap-geometry";
import type { CanvasNodeFrame } from "../../core/schema/document";
import { nearestSortedCanvasSnap, type CanvasSnapAnchor, type CanvasSnapGuide } from "./canvas-snapping";

const RESIZE_ACQUIRE_PX = 6;
const RESIZE_RELEASE_PX = 10;
const SIZE_MATCH_OFFSET_PX = 12;
const COINCIDENT_EPSILON = 1e-4;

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

export function resizeSnapCoordinate(options: ResizeSnapCoordinateOptions) {
  const {
    activeAnchor,
    axis,
    index,
    value,
    movingBounds,
    proportional = false,
    transform,
    inverseTransform,
    zoom = 1,
  } = options;
  const isEnd = axis === "x" ? activeAnchor.includes("right") : activeAnchor.includes("bottom");
  const isStart = axis === "x" ? activeAnchor.includes("left") : activeAnchor.includes("top");
  if (!isEnd && !isStart) {
    delete index.lock[axis];
    return undefined;
  }
  const held = index.lock[axis];
  if (held !== undefined && Math.abs(held - value) <= RESIZE_RELEASE_PX) return held;
  const targets = axis === "x" ? index.screenX : index.screenY;
  const edgeSnap = nearestSortedCanvasSnap(value, targets, RESIZE_ACQUIRE_PX);
  const fixedEdgeWorld =
    !proportional && movingBounds
      ? axis === "x"
        ? isEnd
          ? movingBounds.left
          : movingBounds.right
        : isEnd
          ? movingBounds.top
          : movingBounds.bottom
      : undefined;
  const sizeSnap =
    fixedEdgeWorld !== undefined && transform
      ? magneticSameSizeSnap({
          axis,
          fixedEdgeWorld,
          index,
          sign: isEnd ? 1 : -1,
          transform,
          inverseTransform: inverseTransform ?? transform.copy().invert(),
          value,
          zoom,
        })
      : undefined;
  const snapped = pickCloserCandidate(value, edgeSnap, sizeSnap);
  if (snapped !== undefined) index.lock[axis] = snapped;
  else delete index.lock[axis];
  return snapped;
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
  const targetScreen = transform.point(axis === "x" ? { x: targetWorld, y: 0 } : { x: 0, y: targetWorld })[
    axis
  ];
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
    appendAxisResizeGuide(point.x, "x", index, effectiveBounds, guides, anchors);
  }
  if (y !== undefined) {
    appendAxisResizeGuide(point.y, "y", index, effectiveBounds, guides, anchors);
  }
  if (effectiveBounds && !proportional) {
    appendSameSizeGuides(effectiveBounds, index, zoom, guides);
  }
  return { guides, anchors };
}

function projectResizedBounds(
  base: CanvasBounds,
  activeAnchor: string,
  point: { x: number; y: number },
): CanvasBounds {
  const left = activeAnchor.includes("left") ? Math.min(point.x, base.right) : base.left;
  const right = activeAnchor.includes("right") ? Math.max(point.x, base.left) : base.right;
  const top = activeAnchor.includes("top") ? Math.min(point.y, base.bottom) : base.top;
  const bottom = activeAnchor.includes("bottom") ? Math.max(point.y, base.top) : base.bottom;
  return {
    left,
    top,
    right,
    bottom,
    centerX: (left + right) / 2,
    centerY: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
  };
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
  const matched = nearestSortedCanvasSnap(worldCoord, coords, COINCIDENT_EPSILON);
  const boxes = matched !== undefined ? (boxesByCoord.get(matched) ?? []) : [];
  if (matched === undefined || !boxes.length) return;
  let min = movingBounds ? (axis === "x" ? movingBounds.top : movingBounds.left) : Number.POSITIVE_INFINITY;
  let max = movingBounds
    ? axis === "x"
      ? movingBounds.bottom
      : movingBounds.right
    : Number.NEGATIVE_INFINITY;
  for (const box of boxes) {
    const start = axis === "x" ? box.top : box.left;
    const end = axis === "x" ? box.bottom : box.right;
    if (start < min) min = start;
    if (end > max) max = end;
    anchors.push(axis === "x" ? { x: matched, y: box.centerY } : { x: box.centerX, y: matched });
  }
  if (movingBounds) {
    anchors.push(
      axis === "x" ? { x: matched, y: movingBounds.centerY } : { x: movingBounds.centerX, y: matched },
    );
  }
  if (min <= max) {
    guides.push({
      kind: "alignment",
      points: axis === "x" ? [matched, min, matched, max] : [min, matched, max, matched],
    });
  }
}

function nearestPeerBox(
  moving: CanvasBounds,
  peers: readonly CanvasBounds[] | undefined,
): CanvasBounds | undefined {
  if (!peers?.length) return undefined;
  let best = peers[0]!;
  let bestDist = (best.centerX - moving.centerX) ** 2 + (best.centerY - moving.centerY) ** 2;
  for (let i = 1; i < peers.length; i += 1) {
    const candidate = peers[i]!;
    const dist = (candidate.centerX - moving.centerX) ** 2 + (candidate.centerY - moving.centerY) ** 2;
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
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
    const peer = nearestPeerBox(moving, index.boxesByWidth.get(matchedWidth));
    if (peer) {
      // Place horizontal same-width rulers above the top edge so they never collide with the
      // centered `width × height` resize badge seated below the bottom edge.
      guides.push(
        { kind: "spacing", points: [moving.left, moving.top - offset, moving.right, moving.top - offset] },
        { kind: "spacing", points: [peer.left, peer.top - offset, peer.right, peer.top - offset] },
      );
    }
  }
  const matchedHeight = nearestSortedCanvasSnap(Math.round(moving.height), index.heights, 1);
  if (matchedHeight !== undefined) {
    const peer = nearestPeerBox(moving, index.boxesByHeight.get(matchedHeight));
    if (peer) {
      guides.push(
        {
          kind: "spacing",
          points: [moving.right + offset, moving.top, moving.right + offset, moving.bottom],
        },
        { kind: "spacing", points: [peer.right + offset, peer.top, peer.right + offset, peer.bottom] },
      );
    }
  }
}
