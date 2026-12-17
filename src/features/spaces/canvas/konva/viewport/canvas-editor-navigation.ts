import { clamp, compact, intersectionBy } from "es-toolkit";

import { CANVAS_FIT_MAX_ZOOM, CANVAS_MIN_ZOOM } from "../../core/canvas-zoom";
import type { CanvasRect, CanvasViewport } from "../../core/contracts/canvas-editor-port";
import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import { screenPointFromCanvas, zoomViewportAt } from "../../core/viewport-math";

/** Canvas layout nodeIds are schema-unique, so the intersection cannot drop a layout. */
function layoutNodeId(item: CanvasNodeLayoutV1 | string) {
  return typeof item === "string" ? item : item.nodeId;
}

interface CanvasNavigationContext {
  layouts(): readonly CanvasNodeLayoutV1[];
  selectedNodeIds(): ReadonlySet<string>;
  setSelection(nodeIds: readonly string[]): void;
  setViewport(viewport: CanvasViewport): void;
  size(): { width: number; height: number };
  viewport(): CanvasViewport;
}

type CanvasRevealMode = "ensure-visible" | "focus";

export function zoomCanvasViewport(context: CanvasNavigationContext, factor: number) {
  setCanvasZoom(context, context.viewport().zoom * factor);
}

export function setCanvasZoom(context: CanvasNavigationContext, zoom: number) {
  const size = context.size();
  context.setViewport(zoomViewportAt(context.viewport(), { x: size.width / 2, y: size.height / 2 }, zoom));
}

export function revealCanvasLayouts(
  context: CanvasNavigationContext,
  nodeIds: readonly string[],
  mode: CanvasRevealMode,
) {
  const layouts = intersectionBy(context.layouts(), nodeIds, layoutNodeId);
  const bounds = mergeBounds(layouts.map(({ frame }) => frame));
  if (!bounds) return;
  context.setSelection(nodeIds);
  applyRevealViewport(context, bounds, mode);
}

export function revealCanvasTargets(
  context: CanvasNavigationContext & { setStructureSelection(structureNodeIds: readonly string[]): void },
  targetIds: readonly string[],
  mode: CanvasRevealMode,
  structureBoundsById: ReadonlyMap<string, CanvasRect>,
) {
  const layouts = intersectionBy(context.layouts(), targetIds, layoutNodeId);
  if (layouts.length) return revealCanvasLayouts(context, targetIds, mode);
  const bounds = mergeBounds(compact(targetIds.map((id) => structureBoundsById.get(id))));
  if (!bounds) return;
  context.setStructureSelection(targetIds);
  applyRevealViewport(context, bounds, mode);
}

export function fitCanvasObjects(
  context: Pick<CanvasNavigationContext, "setViewport" | "size" | "viewport">,
  objects: Iterable<CanvasRect>,
) {
  const bounds = mergeBounds([...objects]);
  if (bounds) fitCanvasBounds(context, bounds);
}

export function fitCanvasBounds(
  context: Pick<CanvasNavigationContext, "setViewport" | "size" | "viewport">,
  bounds: CanvasRect,
) {
  const size = context.size();
  const padding = 80;
  const availableWidth = Math.max(1, size.width - padding * 2);
  const availableHeight = Math.max(1, size.height - padding * 2);
  const zoom = clamp(
    Math.min(availableWidth / bounds.width, availableHeight / bounds.height),
    CANVAS_MIN_ZOOM,
    CANVAS_FIT_MAX_ZOOM,
  );
  context.setViewport(centerBoundsAtZoom(bounds, size, zoom));
}

function applyRevealViewport(
  context: Pick<CanvasNavigationContext, "setViewport" | "size" | "viewport">,
  bounds: CanvasRect,
  mode: CanvasRevealMode,
) {
  const viewport = context.viewport();
  const size = context.size();
  if (mode === "focus") {
    context.setViewport(centerBoundsAtZoom(bounds, size, viewport.zoom));
  } else if (!isVisible(bounds, viewport, size)) {
    context.setViewport(ensureBoundsVisible(bounds, viewport, size));
  }
}

function centerBoundsAtZoom(
  bounds: CanvasRect,
  size: { width: number; height: number },
  zoom: number,
): CanvasViewport {
  return {
    x: (size.width - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: (size.height - bounds.height * zoom) / 2 - bounds.y * zoom,
    zoom,
  };
}

function mergeBounds(bounds: readonly CanvasRect[]): CanvasRect | undefined {
  if (!bounds.length) return undefined;
  const left = Math.min(...bounds.map(({ x }) => x));
  const top = Math.min(...bounds.map(({ y }) => y));
  const right = Math.max(...bounds.map(({ x, width }) => x + width));
  const bottom = Math.max(...bounds.map(({ y, height }) => y + height));
  return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
}

function isVisible(bounds: CanvasRect, viewport: CanvasViewport, size: { width: number; height: number }) {
  const topLeft = screenPointFromCanvas(bounds, viewport);
  const bottomRight = screenPointFromCanvas(
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    viewport,
  );
  return topLeft.x >= 0 && topLeft.y >= 0 && bottomRight.x <= size.width && bottomRight.y <= size.height;
}

function ensureBoundsVisible(
  bounds: CanvasRect,
  viewport: CanvasViewport,
  size: { width: number; height: number },
) {
  const padding = 32;
  const topLeft = screenPointFromCanvas(bounds, viewport);
  const bottomRight = screenPointFromCanvas(
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    viewport,
  );
  const availableWidth = Math.max(0, size.width - padding * 2);
  const availableHeight = Math.max(0, size.height - padding * 2);
  const centerX = (topLeft.x + bottomRight.x) / 2;
  const centerY = (topLeft.y + bottomRight.y) / 2;
  const x =
    bottomRight.x - topLeft.x > availableWidth
      ? viewport.x + size.width / 2 - centerX
      : viewport.x + Math.max(padding - topLeft.x, Math.min(0, size.width - padding - bottomRight.x));
  const y =
    bottomRight.y - topLeft.y > availableHeight
      ? viewport.y + size.height / 2 - centerY
      : viewport.y + Math.max(padding - topLeft.y, Math.min(0, size.height - padding - bottomRight.y));
  return { x, y, zoom: viewport.zoom };
}
