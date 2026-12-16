import { boundsPoints, type CanvasBounds, translateCanvasBounds } from "../../core/canvas-snap-geometry";
import { nearestSortedCanvasSnap, type CanvasSnapAnchor, type CanvasSnapGuide } from "./canvas-snapping";
import type { CanvasTranslationSnapIndex } from "./canvas-translation-snap-index";
import { spacingSnap } from "./spacing-snap";

const COINCIDENT_EPSILON = 1e-4;
const MAX_ALIGNMENT_TARGETS = 6;

export interface AxisSnapMatch {
  kind: "alignment" | "spacing";
  offset: number;
  guides: CanvasSnapGuide[];
  anchors: CanvasSnapAnchor[];
}

export function axisSnap(
  moving: CanvasBounds,
  index: CanvasTranslationSnapIndex,
  axis: "x" | "y",
  tolerance: number,
): AxisSnapMatch | undefined {
  const spacing = spacingSnap(moving, index, axis, tolerance);
  const alignment = alignmentSnap(moving, index, axis, tolerance);
  if (!spacing) return alignment;
  if (!alignment) return spacing;
  return Math.abs(alignment.offset) < Math.abs(spacing.offset) ? alignment : spacing;
}

/** Fast locked-axis refresh for alignment snaps: avoids re-running spacingSnap on every locked drag frame. */
export function refreshAlignmentSnap(
  placed: CanvasBounds,
  index: CanvasTranslationSnapIndex,
  axis: "x" | "y",
): Pick<AxisSnapMatch, "guides" | "anchors"> {
  const { guides, anchors } = collectCoincidentAlignments(placed, index, axis, 0);
  return { guides, anchors };
}

function alignmentSnap(
  moving: CanvasBounds,
  index: CanvasTranslationSnapIndex,
  axis: "x" | "y",
  tolerance: number,
): AxisSnapMatch | undefined {
  const targets = axis === "x" ? index.x : index.y;
  const points = boundsPoints(moving, axis);
  const match = nearestAlignment(points, targets, tolerance);
  if (!match) return undefined;
  const moved = translateCanvasBounds(
    moving,
    axis === "x" ? { x: match.offset, y: 0 } : { x: 0, y: match.offset },
  );
  return collectCoincidentAlignments(moved, index, axis, match.offset);
}

/** Once snapped to `offset`, emit guides and anchors for every edge/center on `axis` that coincides. */
function collectCoincidentAlignments(
  moved: CanvasBounds,
  index: CanvasTranslationSnapIndex,
  axis: "x" | "y",
  offset: number,
): AxisSnapMatch {
  const targets = axis === "x" ? index.x : index.y;
  const boxesByCoord = axis === "x" ? index.boxesByX : index.boxesByY;
  const seen = new Set<number>();
  const guides: CanvasSnapGuide[] = [];
  const anchors: CanvasSnapAnchor[] = [];
  for (const point of boundsPoints(moved, axis)) {
    const target = nearestSortedCanvasSnap(point, targets, COINCIDENT_EPSILON);
    if (target === undefined || seen.has(target)) continue;
    seen.add(target);
    const boxes = selectNearestBoxes(moved, boxesByCoord.get(target) ?? [], axis);
    guides.push({
      kind: "alignment",
      points: alignmentGuidePoints(moved, boxes, target, axis),
    });
    appendAlignmentAnchors({ anchors, moved, targets: boxes, value: target, axis });
  }
  return { kind: "alignment", offset, guides, anchors };
}

function nearestAlignment(points: readonly number[], targets: readonly number[], tolerance: number) {
  let nearest: { offset: number; value: number } | undefined;
  for (const point of points) {
    const target = nearestSortedCanvasSnap(point, targets, tolerance);
    if (target === undefined) continue;
    const offset = target - point;
    if (!nearest || Math.abs(offset) < Math.abs(nearest.offset)) {
      nearest = { offset, value: target };
    }
  }
  return nearest;
}

function crossDistance(a: CanvasBounds, b: CanvasBounds, axis: "x" | "y"): number {
  const aStart = axis === "x" ? a.top : a.left;
  const aEnd = axis === "x" ? a.bottom : a.right;
  const bStart = axis === "x" ? b.top : b.left;
  const bEnd = axis === "x" ? b.bottom : b.right;
  if (aEnd < bStart) return bStart - aEnd;
  if (bEnd < aStart) return aStart - bEnd;
  return 0;
}

function selectNearestBoxes(
  moved: CanvasBounds,
  boxes: readonly CanvasBounds[],
  axis: "x" | "y",
): readonly CanvasBounds[] {
  if (boxes.length <= MAX_ALIGNMENT_TARGETS) return boxes;
  return boxes
    .toSorted((left, right) => crossDistance(moved, left, axis) - crossDistance(moved, right, axis))
    .slice(0, MAX_ALIGNMENT_TARGETS);
}

function alignmentGuidePoints(
  bounds: CanvasBounds,
  targets: readonly CanvasBounds[],
  value: number,
  axis: "x" | "y",
): [number, number, number, number] {
  let min = axis === "x" ? bounds.top : bounds.left;
  let max = axis === "x" ? bounds.bottom : bounds.right;
  for (const box of targets) {
    const start = axis === "x" ? box.top : box.left;
    const end = axis === "x" ? box.bottom : box.right;
    if (start < min) min = start;
    if (end > max) max = end;
  }
  return axis === "x" ? [value, min, value, max] : [min, value, max, value];
}

function appendAlignmentAnchors(input: {
  anchors: CanvasSnapAnchor[];
  moved: CanvasBounds;
  targets: readonly CanvasBounds[];
  value: number;
  axis: "x" | "y";
}) {
  const { anchors, moved, targets, value, axis } = input;
  const addBoxAnchor = (box: CanvasBounds) => {
    const center = axis === "x" ? box.centerY : box.centerX;
    anchors.push(axis === "x" ? { x: value, y: center } : { x: center, y: value });
  };
  addBoxAnchor(moved);
  for (const box of targets) addBoxAnchor(box);
}
