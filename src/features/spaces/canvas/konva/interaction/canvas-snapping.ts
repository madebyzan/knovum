import { canvasFrameBounds } from "../../core/canvas-snap-geometry";
import type { CanvasNodeFrame } from "../../core/schema/document";

export interface CanvasSnapAnchor {
  x: number;
  y: number;
}

export interface CanvasSnapGuide {
  kind: "alignment" | "measurement" | "spacing";
  points: readonly [number, number, number, number];
  /** Perpendicular corridor span [start, end] for spacing guides, used for subtle translucent fill. */
  band?: readonly [number, number];
}

interface CanvasResizeBadge {
  height: number;
  width: number;
  x: number;
  y: number;
}

export interface CanvasGestureFeedback {
  guides: readonly CanvasSnapGuide[];
  anchors?: readonly CanvasSnapAnchor[];
  resize?: CanvasResizeBadge;
}

export function nearestSortedCanvasSnap(value: number, targets: readonly number[], tolerance: number) {
  let low = 0;
  let high = targets.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((targets[middle] ?? Number.POSITIVE_INFINITY) < value) low = middle + 1;
    else high = middle;
  }
  const before = targets[low - 1];
  const after = targets[low];
  const closest =
    before === undefined || (after !== undefined && after - value < value - before) ? after : before;
  return closest !== undefined && Math.abs(closest - value) <= tolerance ? closest : undefined;
}

export function frameSnapCoordinates(frames: readonly CanvasNodeFrame[]) {
  const bounds = frames.map(canvasFrameBounds);
  return {
    x: bounds.flatMap(({ left, centerX, right }) => [left, centerX, right]),
    y: bounds.flatMap(({ top, centerY, bottom }) => [top, centerY, bottom]),
  };
}
