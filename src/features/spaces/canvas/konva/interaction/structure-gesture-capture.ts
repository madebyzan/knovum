import type Konva from "konva";

import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import {
  ancestorsOf,
  createStructureIndex,
  effectiveOperationRoots,
} from "../../../model/structure/structure-index";
import { isStructureNodeEffectivelyLocked } from "../../../model/structure/structure-queries";
import type { CanvasPoint, CanvasRect } from "../../core/contracts/canvas-editor-port";
import { createCanvasTranslationSnapIndex } from "./canvas-translation-snap-index";
import { createTranslationSnapSession } from "./translation-snap-session";

interface StructureGestureCaptureInput {
  id: string;
  target?: Konva.Node | undefined;
  snapshot: SpaceEditSnapshot;
  selectedIds: readonly string[];
  boundsByNodeId: ReadonlyMap<string, CanvasRect>;
}

function unionRect(rects: readonly CanvasRect[]): CanvasRect {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const rect of rects) {
    if (rect.x < minX) minX = rect.x;
    if (rect.y < minY) minY = rect.y;
    if (rect.x + rect.width > maxX) maxX = rect.x + rect.width;
    if (rect.y + rect.height > maxY) maxY = rect.y + rect.height;
  }
  return { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
}

export function captureStructureGesture({
  id,
  target,
  snapshot,
  selectedIds,
  boundsByNodeId,
}: StructureGestureCaptureInput) {
  const index = createStructureIndex(snapshot.structure);
  const selectedAncestor = ancestorsOf(id, index).some((ancestor) => selectedIds.includes(ancestor.id));
  const roots = effectiveOperationRoots(
    selectedIds.includes(id) || selectedAncestor ? selectedIds : [id],
    index,
  )
    .filter(({ id: rootId }) => !isStructureNodeEffectivelyLocked(rootId, index))
    .map(({ id: rootId }) => rootId);
  if (!roots.length) return undefined;
  const moving = new Set(roots);
  const stationary = [...boundsByNodeId].filter(
    ([rootId]) =>
      !moving.has(rootId) && !ancestorsOf(rootId, index).some((ancestor) => moving.has(ancestor.id)),
  );
  const movingRects = roots.flatMap((rootId) => {
    const rect = boundsByNodeId.get(rootId);
    return rect ? [rect] : [];
  });
  // Multi-selection snaps its combined union bounding box (O(1) per frame like Figma) instead of
  // snapping hundreds of individual node edges; when nothing is stationary (Select All), skip snapping.
  const snap =
    stationary.length === 0 || movingRects.length === 0
      ? (delta: CanvasPoint) => ({ x: delta.x, y: delta.y, guides: [] as const })
      : createTranslationSnapSession(
          movingRects.length > 1 ? [snapFrame(unionRect(movingRects))] : [snapFrame(movingRects[0]!)],
          createCanvasTranslationSnapIndex(stationary.map(([, frame]) => snapFrame(frame))),
        );
  return {
    id,
    snapshot,
    roots,
    hasStationaryTargets: stationary.length > 0,
    target,
    origin: target ? target.position() : { x: 0, y: 0 },
    snap,
  };
}

function snapFrame(frame: CanvasRect) {
  return { x: frame.x, y: frame.y, width: frame.width, height: frame.height, rotation: 0 };
}
