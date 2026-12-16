import {
  canvasFrameBounds,
  translateCanvasBounds,
  unionCanvasBounds,
  type CanvasBounds,
} from "../../core/canvas-snap-geometry";
import type { CanvasNodeFrame } from "../../core/schema/document";
import type { CanvasSnapAnchor, CanvasSnapGuide } from "./canvas-snapping";
import type { CanvasTranslationSnapIndex } from "./canvas-translation-snap-index";
import { axisSnap, refreshAlignmentSnap } from "./canvas-translation-snapping";
import { spacingSnap } from "./spacing-snap";

type Axis = "x" | "y";
interface Lock {
  kind: "alignment" | "spacing";
  position: number;
  guides: CanvasSnapGuide[];
  anchors: CanvasSnapAnchor[];
}

export interface TranslationSnapResult {
  x: number;
  y: number;
  guides: CanvasSnapGuide[];
  anchors: CanvasSnapAnchor[];
}

export interface TranslationSnapSession {
  (proposed: { x: number; y: number }, zoom: number): TranslationSnapResult;
  reset(): void;
}

/** A gesture owns its magnetic targets. Acquire at 6 screen pixels, release at 10, never re-elect while held. */
export function createTranslationSnapSession(
  frames: readonly CanvasNodeFrame[],
  index: CanvasTranslationSnapIndex,
): TranslationSnapSession {
  const original = unionCanvasBounds(frames.map(canvasFrameBounds));
  const lockByAxis: Partial<Record<Axis, Lock>> = {};

  function resolve(moving: CanvasBounds, proposed: { x: number; y: number }, axis: Axis, zoom: number) {
    const held = lockByAxis[axis];
    if (
      held &&
      Math.abs(held.position - proposed[axis]) <= 10 / zoom &&
      intersectsCross(moving, held, axis)
    ) {
      return held;
    }
    const match = axisSnap(moving, index, axis, 6 / zoom);
    const lock: Lock | undefined = match
      ? {
          kind: match.kind,
          position: proposed[axis] + match.offset,
          guides: match.guides,
          anchors: match.anchors,
        }
      : undefined;
    if (lock) lockByAxis[axis] = lock;
    else delete lockByAxis[axis];
    return lock ?? { kind: "alignment" as const, position: proposed[axis], guides: [], anchors: [] };
  }

  function refreshLockedAxis(placed: CanvasBounds, axis: Axis) {
    const lock = lockByAxis[axis];
    if (!lock) return;
    const refreshed =
      lock.kind === "alignment"
        ? refreshAlignmentSnap(placed, index, axis)
        : spacingSnap(placed, index, axis, 1e-4);
    if (lock.kind === "spacing" && !refreshed) {
      delete lockByAxis[axis];
      return;
    }
    lock.guides = refreshed?.guides ?? [];
    lock.anchors = refreshed?.anchors ?? [];
  }

  const axisGuides = (axis: Axis) => lockByAxis[axis]?.guides ?? [];
  const axisAnchors = (axis: Axis) => lockByAxis[axis]?.anchors ?? [];

  const snap = (proposed: { x: number; y: number }, zoom: number): TranslationSnapResult => {
    const moving = translateCanvasBounds(original, proposed);
    const x = resolve(moving, proposed, "x", zoom);
    const y = resolve(moving, proposed, "y", zoom);
    const placed = translateCanvasBounds(original, { x: x.position, y: y.position });
    // Recompute locked guides & intersection anchors from `placed` using only the locked snap kind,
    // keeping alignment spans & `×` markers attached to the moving card without double-scanning.
    refreshLockedAxis(placed, "x");
    refreshLockedAxis(placed, "y");
    return {
      x: x.position,
      y: y.position,
      guides: [...axisGuides("x"), ...axisGuides("y")],
      anchors: [...axisAnchors("x"), ...axisAnchors("y")],
    };
  };

  return Object.assign(snap, {
    reset() {
      delete lockByAxis.x;
      delete lockByAxis.y;
    },
  });
}

function intersectsCross(moving: CanvasBounds, lock: Lock, axis: Axis) {
  if (lock.kind === "spacing" && lock.guides.length === 0) return false;
  const start = axis === "x" ? moving.top : moving.left;
  const end = axis === "x" ? moving.bottom : moving.right;
  return lock.guides.every(({ points, kind }) => {
    if (kind !== "spacing") return true;
    const cross = points[axis === "x" ? 1 : 0];
    return cross >= start && cross <= end;
  });
}
