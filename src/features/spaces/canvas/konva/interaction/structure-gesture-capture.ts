import type Konva from "konva";

import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import {
  ancestorsOf,
  createStructureIndex,
  effectiveOperationRoots,
} from "../../../model/structure/structure-index";
import { isStructureNodeEffectivelyLocked } from "../../../model/structure/structure-queries";
import type { CanvasPoint, CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasSnapAnchor, CanvasSnapGuide } from "./canvas-snapping";
import { createCanvasTranslationSnapIndex } from "./canvas-translation-snap-index";
import { createTranslationSnapSession, type TranslationSnapSession } from "./translation-snap-session";

interface StructureGestureCaptureInput {
  id: string;
  target?: Konva.Node | undefined;
  snapshot: SpaceEditSnapshot;
  selectedIds: readonly string[];
  boundsByNodeId: ReadonlyMap<string, CanvasRect>;
  /** Current viewport bounds in world coordinates; filters out off-screen ghost snap targets. */
  viewportRect?: CanvasRect;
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

function rectsIntersect(a: CanvasRect, b: CanvasRect): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

function rectContains(outer: CanvasRect, inner: CanvasRect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function expandRect(rect: CanvasRect, factor: number): CanvasRect {
  const padX = rect.width * factor;
  const padY = rect.height * factor;
  return {
    x: rect.x - padX,
    y: rect.y - padY,
    width: rect.width + padX * 2,
    height: rect.height + padY * 2,
  };
}

export function captureStructureGesture({
  id,
  target,
  snapshot,
  selectedIds,
  boundsByNodeId,
  viewportRect,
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
  const movingRects = roots.flatMap((rootId) => {
    const rect = boundsByNodeId.get(rootId);
    return rect ? [rect] : [];
  });
  const allStationary = [...boundsByNodeId].filter(
    ([rootId]) =>
      !moving.has(rootId) && !ancestorsOf(rootId, index).some((ancestor) => moving.has(ancestor.id)),
  );
  // Multi-selection snaps its combined union bounding box (O(1) per frame like Figma) instead of
  // snapping hundreds of individual node edges; when nothing is stationary (Select All), skip snapping.
  const movingFrames =
    movingRects.length === 0
      ? []
      : movingRects.length > 1
        ? [snapFrame(unionRect(movingRects))]
        : [snapFrame(movingRects[0]!)];

  let snapScope: CanvasRect | undefined;
  let activeSession: TranslationSnapSession | undefined;

  function buildSessionForViewport(currentViewport: CanvasRect | undefined) {
    if (allStationary.length === 0 || movingFrames.length === 0) {
      snapScope = undefined;
      activeSession = undefined;
      return;
    }
    snapScope = currentViewport
      ? expandRect(
          movingRects.length ? unionRect([currentViewport, unionRect(movingRects)]) : currentViewport,
          0.5,
        )
      : undefined;
    const scopedStationary = snapScope
      ? allStationary.filter(([, rect]) => rectsIntersect(rect, snapScope!))
      : allStationary;
    activeSession =
      scopedStationary.length === 0
        ? undefined
        : createTranslationSnapSession(
            movingFrames,
            createCanvasTranslationSnapIndex(scopedStationary.map(([, frame]) => snapFrame(frame))),
          );
  }

  buildSessionForViewport(viewportRect);

  const snap = (delta: CanvasPoint, zoom: number, currentViewport?: CanvasRect) => {
    if (currentViewport && snapScope && !rectContains(snapScope, currentViewport)) {
      buildSessionForViewport(currentViewport);
    }
    if (!activeSession) {
      return {
        x: delta.x,
        y: delta.y,
        guides: [] as readonly CanvasSnapGuide[],
        anchors: [] as readonly CanvasSnapAnchor[],
      };
    }
    return activeSession(delta, zoom);
  };

  return {
    id,
    snapshot,
    roots,
    hasStationaryTargets: allStationary.length > 0,
    target,
    origin: target ? target.position() : { x: 0, y: 0 },
    snap,
    resetSnap() {
      activeSession?.reset();
    },
  };
}

function snapFrame(frame: CanvasRect) {
  return { x: frame.x, y: frame.y, width: frame.width, height: frame.height, rotation: 0 };
}
