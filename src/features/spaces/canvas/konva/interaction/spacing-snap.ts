import {
  boundsEnd,
  boundsSize,
  boundsStart,
  translateCanvasBounds,
  type CanvasBounds,
} from "../../core/canvas-snap-geometry";
import type { CanvasSnapAnchor, CanvasSnapGuide } from "./canvas-snapping";
import type { CanvasTranslationSnapIndex } from "./canvas-translation-snap-index";
import { nearestSpacingNeighbor } from "./spacing-neighbor";

type Axis = "x" | "y";
const CHAIN_GAP_TOLERANCE = 1;
const MAX_CHAIN_LINKS = 6;

interface SpacingMatch {
  offset: number;
  guides: CanvasSnapGuide[];
  anchors: CanvasSnapAnchor[];
}

function overlapSpan(bounds: readonly CanvasBounds[], axis: Axis): readonly [number, number] | undefined {
  const start = Math.max(...bounds.map((box) => (axis === "x" ? box.top : box.left)));
  const end = Math.min(...bounds.map((box) => (axis === "x" ? box.bottom : box.right)));
  return start < end ? [start, end] : undefined;
}

function spacingGuide(
  from: number,
  to: number,
  span: readonly [number, number],
  axis: Axis,
): CanvasSnapGuide {
  const cross = (span[0] + span[1]) / 2;
  return {
    kind: "spacing",
    points: axis === "x" ? [from, cross, to, cross] : [cross, from, cross, to],
    band: span,
  };
}

/** Collects additional equal-gap links beyond the anchor pair so 3+ card rows light up together. */
function extendSpacingChain(
  anchor: CanvasBounds,
  gap: number,
  axis: Axis,
  side: "before" | "after",
  index: CanvasTranslationSnapIndex,
  guides: CanvasSnapGuide[],
) {
  let current = anchor;
  for (let step = 0; step < MAX_CHAIN_LINKS; step += 1) {
    const next = nearestSpacingNeighbor(index, current, axis, side);
    if (!next) break;
    const earlier = side === "before" ? next : current;
    const later = side === "before" ? current : next;
    const nextGap = boundsStart(later, axis) - boundsEnd(earlier, axis);
    if (Math.abs(nextGap - gap) > CHAIN_GAP_TOLERANCE) break;
    const span = overlapSpan([earlier, later], axis);
    if (!span) break;
    guides.push(spacingGuide(boundsEnd(earlier, axis), boundsStart(later, axis), span, axis));
    current = next;
  }
}

/** Equal gaps between neighbors, or continuation of a neighboring pair's existing gap (with chain extension). */
export function spacingSnap(
  moving: CanvasBounds,
  index: CanvasTranslationSnapIndex,
  axis: Axis,
  tolerance: number,
): SpacingMatch | undefined {
  const before = nearestSpacingNeighbor(index, moving, axis, "before");
  const after = nearestSpacingNeighbor(index, moving, axis, "after");
  const candidates: SpacingMatch[] = [];
  const centered = centeredSpacing({ moving, before, after, axis }, index);
  if (centered) candidates.push(centered);
  for (const side of ["before", "after"] as const) {
    const neighbor = side === "before" ? before : after;
    if (!neighbor) continue;
    const continuation = continueSpacing({ moving, neighbor, axis, side }, index);
    if (continuation) candidates.push(continuation);
  }
  return candidates
    .filter(({ offset }) => Math.abs(offset) <= tolerance)
    .toSorted((left, right) => Math.abs(left.offset) - Math.abs(right.offset))[0];
}

function centeredSpacing(
  input: {
    moving: CanvasBounds;
    before: CanvasBounds | undefined;
    after: CanvasBounds | undefined;
    axis: Axis;
  },
  index: CanvasTranslationSnapIndex,
): SpacingMatch | undefined {
  const { moving, before, after, axis } = input;
  if (!before || !after) return undefined;
  const span = overlapSpan([before, moving, after], axis);
  const gap = (boundsStart(after, axis) - boundsEnd(before, axis) - boundsSize(moving, axis)) / 2;
  if (!span || gap <= 0) return undefined;
  const offset = boundsEnd(before, axis) + gap - boundsStart(moving, axis);
  const guides: CanvasSnapGuide[] = [
    spacingGuide(boundsEnd(before, axis), boundsStart(moving, axis) + offset, span, axis),
    spacingGuide(boundsEnd(moving, axis) + offset, boundsStart(after, axis), span, axis),
  ];
  extendSpacingChain(before, gap, axis, "before", index, guides);
  extendSpacingChain(after, gap, axis, "after", index, guides);
  return { offset, guides, anchors: [] };
}

function continueSpacing(
  input: { moving: CanvasBounds; neighbor: CanvasBounds; axis: Axis; side: "before" | "after" },
  index: CanvasTranslationSnapIndex,
): SpacingMatch | undefined {
  const { moving, neighbor, axis, side } = input;
  const outer = nearestSpacingNeighbor(index, neighbor, axis, side);
  if (!outer) return undefined;
  const earlier = side === "before" ? outer : neighbor;
  const later = side === "before" ? neighbor : outer;
  const gap = boundsStart(later, axis) - boundsEnd(earlier, axis);
  if (gap <= 0) return undefined;
  const offset =
    side === "before"
      ? boundsEnd(neighbor, axis) + gap - boundsStart(moving, axis)
      : boundsStart(neighbor, axis) - gap - boundsEnd(moving, axis);
  const moved = translateCanvasBounds(moving, axis === "x" ? { x: offset, y: 0 } : { x: 0, y: offset });
  const span = overlapSpan([earlier, later, moved], axis);
  if (!span) return undefined;
  const guides: CanvasSnapGuide[] = [
    spacingGuide(boundsEnd(earlier, axis), boundsStart(later, axis), span, axis),
    spacingGuide(
      side === "before" ? boundsEnd(neighbor, axis) : boundsEnd(moved, axis),
      side === "before" ? boundsStart(moved, axis) : boundsStart(neighbor, axis),
      span,
      axis,
    ),
  ];
  extendSpacingChain(outer, gap, axis, side, index, guides);
  return { offset, guides, anchors: [] };
}
