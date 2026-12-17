import type { CanvasBounds } from "../../core/canvas-snap-geometry";
import { nearestSortedCanvasSnap, type CanvasSnapAnchor, type CanvasSnapGuide } from "./canvas-snapping";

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

const SIZE_MATCH_OFFSET_PX = 12;
const COINCIDENT_EPSILON = 1e-4;

export function projectResizedBounds(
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

function crossSpanOf(box: CanvasBounds, axis: "x" | "y"): readonly [number, number] {
  return axis === "x" ? [box.top, box.bottom] : [box.left, box.right];
}

function anchorPointOf(box: CanvasBounds, matched: number, axis: "x" | "y"): CanvasSnapAnchor {
  return axis === "x" ? { x: matched, y: box.centerY } : { x: box.centerX, y: matched };
}

function findMatchedAxisBoxes(
  worldCoord: number,
  axis: "x" | "y",
  index: CanvasResizeSnapIndex,
): { matched: number; boxes: readonly CanvasBounds[] } | undefined {
  const coords = axis === "x" ? index.x : index.y;
  const boxesByCoord = axis === "x" ? index.boxesByX : index.boxesByY;
  const matched = nearestSortedCanvasSnap(worldCoord, coords, COINCIDENT_EPSILON);
  if (matched === undefined) return undefined;
  const boxes = boxesByCoord.get(matched);
  return boxes?.length ? { matched, boxes } : undefined;
}

function collectAxisGuideSpan(input: {
  boxes: readonly CanvasBounds[];
  movingBounds: CanvasBounds | undefined;
  matched: number;
  axis: "x" | "y";
  anchors: CanvasSnapAnchor[];
}): readonly [number, number] {
  const { boxes, movingBounds, matched, axis, anchors } = input;
  let [min, max] = movingBounds
    ? crossSpanOf(movingBounds, axis)
    : ([Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const);
  for (const box of boxes) {
    const [start, end] = crossSpanOf(box, axis);
    min = Math.min(min, start);
    max = Math.max(max, end);
    anchors.push(anchorPointOf(box, matched, axis));
  }
  if (movingBounds) anchors.push(anchorPointOf(movingBounds, matched, axis));
  return [min, max];
}

export function appendAxisResizeGuide(input: {
  worldCoord: number;
  axis: "x" | "y";
  index: CanvasResizeSnapIndex;
  movingBounds: CanvasBounds | undefined;
  guides: CanvasSnapGuide[];
  anchors: CanvasSnapAnchor[];
}) {
  const { worldCoord, axis, index, movingBounds, guides, anchors } = input;
  const match = findMatchedAxisBoxes(worldCoord, axis, index);
  if (!match) return;
  const { matched, boxes } = match;
  const [min, max] = collectAxisGuideSpan({
    boxes,
    movingBounds,
    matched,
    axis,
    anchors,
  });
  if (min > max) return;
  guides.push({
    kind: "alignment",
    points: axis === "x" ? [matched, min, matched, max] : [min, matched, max, matched],
  });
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

export function appendSameSizeGuides(
  moving: CanvasBounds,
  index: CanvasResizeSnapIndex,
  zoom: number,
  guides: CanvasSnapGuide[],
) {
  const offset = SIZE_MATCH_OFFSET_PX / zoom;
  const matchedWidth = nearestSortedCanvasSnap(Math.round(moving.width), index.widths, 1);
  const widthPeer =
    matchedWidth === undefined ? undefined : nearestPeerBox(moving, index.boxesByWidth.get(matchedWidth));
  if (widthPeer) {
    // Place horizontal same-width rulers above the top edge so they never collide with the
    // centered `width × height` resize badge seated below the bottom edge.
    guides.push(
      { kind: "spacing", points: [moving.left, moving.top - offset, moving.right, moving.top - offset] },
      {
        kind: "spacing",
        points: [widthPeer.left, widthPeer.top - offset, widthPeer.right, widthPeer.top - offset],
      },
    );
  }
  const matchedHeight = nearestSortedCanvasSnap(Math.round(moving.height), index.heights, 1);
  const heightPeer =
    matchedHeight === undefined
      ? undefined
      : nearestPeerBox(moving, index.boxesByHeight.get(matchedHeight));
  if (heightPeer) {
    guides.push(
      {
        kind: "spacing",
        points: [moving.right + offset, moving.top, moving.right + offset, moving.bottom],
      },
      {
        kind: "spacing",
        points: [heightPeer.right + offset, heightPeer.top, heightPeer.right + offset, heightPeer.bottom],
      },
    );
  }
}
