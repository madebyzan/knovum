import { canvasFrameBounds, type CanvasBounds } from "../../core/canvas-snap-geometry";
import type { CanvasNodeFrame } from "../../core/schema/document";

export interface CanvasTranslationSnapIndex {
  neighborsByAxis: Readonly<
    Record<"x" | "y", { before: readonly CanvasBounds[]; after: readonly CanvasBounds[] }>
  >;
  x: readonly number[];
  extentByX: ReadonlyMap<number, readonly [number, number]>;
  boxesByX: ReadonlyMap<number, readonly CanvasBounds[]>;
  y: readonly number[];
  extentByY: ReadonlyMap<number, readonly [number, number]>;
  boxesByY: ReadonlyMap<number, readonly CanvasBounds[]>;
}

export function createCanvasTranslationSnapIndex(frames: readonly CanvasNodeFrame[]) {
  const bounds = frames.map(canvasFrameBounds);
  const byX = indexAxisBoxes(bounds, "x");
  const byY = indexAxisBoxes(bounds, "y");
  return {
    neighborsByAxis: {
      x: {
        before: bounds.toSorted((a, b) => a.right - b.right),
        after: bounds.toSorted((a, b) => a.left - b.left),
      },
      y: {
        before: bounds.toSorted((a, b) => a.bottom - b.bottom),
        after: bounds.toSorted((a, b) => a.top - b.top),
      },
    },
    x: [...byX.keys()].toSorted(ascending),
    extentByX: alignmentExtents(byX, "x"),
    boxesByX: byX,
    y: [...byY.keys()].toSorted(ascending),
    extentByY: alignmentExtents(byY, "y"),
    boxesByY: byY,
  } satisfies CanvasTranslationSnapIndex;
}

function indexAxisBoxes(bounds: readonly CanvasBounds[], axis: "x" | "y") {
  const boxesByCoordinate = new Map<number, CanvasBounds[]>();
  for (const box of bounds) {
    const coordinates =
      axis === "x" ? [box.left, box.centerX, box.right] : [box.top, box.centerY, box.bottom];
    for (const coordinate of coordinates) {
      const list = boxesByCoordinate.get(coordinate);
      if (list) list.push(box);
      else boxesByCoordinate.set(coordinate, [box]);
    }
  }
  return boxesByCoordinate;
}

function alignmentExtents(
  boxesByCoordinate: ReadonlyMap<number, readonly CanvasBounds[]>,
  axis: "x" | "y",
) {
  const extentByCoordinate = new Map<number, readonly [number, number]>();
  for (const [coordinate, boxes] of boxesByCoordinate) {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const box of boxes) {
      const start = axis === "x" ? box.top : box.left;
      const end = axis === "x" ? box.bottom : box.right;
      if (start < min) min = start;
      if (end > max) max = end;
    }
    extentByCoordinate.set(coordinate, [min, max]);
  }
  return extentByCoordinate;
}

function ascending(left: number, right: number) {
  return left - right;
}
