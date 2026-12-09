import { clamp } from "es-toolkit";

import { CANVAS_CONTENT_MIN_ZOOM, CANVAS_REFERENCE_ZOOM } from "./canvas-zoom";
import type { CanvasNodeFrame } from "./schema/document";

const RESIZE_HANDLE_DIAMETER = 9;
const RESIZE_HANDLE_MIN_DIAMETER = 5;
const RESIZE_HANDLE_HIT_WIDTH = 14;
const MIN_RESIZE_HANDLES_SCREEN_SPAN = 28;
const MIN_CONNECTOR_SCREEN_WIDTH = 72;
const MIN_CONNECTOR_SCREEN_HEIGHT = 56;
const RELATION_LABEL_CLEARANCE = 24;

export function canvasChromeMetrics(zoom: number) {
  const screenPixelsToCanvasUnits = (pixels: number) => pixels / zoom;
  const displayScale = Math.min(Math.max(zoom, 0) / CANVAS_REFERENCE_ZOOM, 1);
  const visualScale = Math.sqrt(displayScale);
  const resizeScreenDiameter = Math.max(RESIZE_HANDLE_MIN_DIAMETER, RESIZE_HANDLE_DIAMETER * visualScale);
  const resizeScreenStrokeWidth = 1 + 0.5 * visualScale;
  const resizeScreenHitWidth = clamp(resizeScreenDiameter + 6, 8, RESIZE_HANDLE_HIT_WIDTH);
  const connectorScale = 0.78 + 0.22 * visualScale;
  const relationScale = 0.65 + 0.35 * visualScale;

  return {
    connector: {
      arrowHalfLength: screenPixelsToCanvasUnits(3.5 * connectorScale),
      arrowPointerSize: screenPixelsToCanvasUnits(3.5 * connectorScale),
      arrowStrokeWidth: screenPixelsToCanvasUnits(1.35 * connectorScale),
      hitExtension: screenPixelsToCanvasUnits(13 * connectorScale),
      offset: screenPixelsToCanvasUnits(20 * connectorScale),
      radius: screenPixelsToCanvasUnits(9 * connectorScale),
      strokeWidth: screenPixelsToCanvasUnits(1),
    },
    group: {
      labelOffset: screenPixelsToCanvasUnits(26),
      rotationOffset: screenPixelsToCanvasUnits(30),
      handleRadius: screenPixelsToCanvasUnits(5),
      hitStrokeWidth: screenPixelsToCanvasUnits(10),
      strokeWidth: screenPixelsToCanvasUnits(1),
    },
    relation: {
      hitStrokeWidth: screenPixelsToCanvasUnits(12),
      pointerLength: screenPixelsToCanvasUnits(7 * relationScale),
      pointerWidth: screenPixelsToCanvasUnits(6 * relationScale),
      selectedStrokeWidth: screenPixelsToCanvasUnits(2 * relationScale),
      strokeWidth: screenPixelsToCanvasUnits(1.5 * relationScale),
    },
    /** World-space resize handle metrics for regular Konva shapes inside scaled layers. */
    resize: {
      cornerRadius: screenPixelsToCanvasUnits(resizeScreenDiameter / 2),
      hitStrokeWidth: screenPixelsToCanvasUnits(resizeScreenHitWidth),
      size: screenPixelsToCanvasUnits(resizeScreenDiameter),
      strokeWidth: screenPixelsToCanvasUnits(resizeScreenStrokeWidth),
    },
    /**
     * Screen-space metrics for `Konva.Transformer`, whose `getAbsoluteTransform()` positions itself
     * directly in screen coordinates and ignores stage scale.
     */
    transformer: {
      anchorCornerRadius: resizeScreenDiameter / 2,
      anchorSize: resizeScreenDiameter,
      anchorStrokeWidth: resizeScreenStrokeWidth,
      borderStrokeWidth: 1,
      hitStrokeWidth: resizeScreenHitWidth,
    },
  } as const;
}

/** Whether the selected bounding box is large enough on screen for corner resize handles. */
export function showsSelectionResizeHandles(
  frames: readonly Pick<CanvasNodeFrame, "x" | "y" | "width" | "height">[],
  zoom: number,
): boolean {
  if (frames.length === 0) return false;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const frame of frames) {
    left = Math.min(left, frame.x);
    top = Math.min(top, frame.y);
    right = Math.max(right, frame.x + frame.width);
    bottom = Math.max(bottom, frame.y + frame.height);
  }
  return Math.min((right - left) * zoom, (bottom - top) * zoom) >= MIN_RESIZE_HANDLES_SCREEN_SPAN;
}

/** Whether a selected card is large enough on screen to host four external connector handles. */
export function showsConnectorControls(
  frame: Pick<CanvasNodeFrame, "width" | "height">,
  zoom: number,
): boolean {
  return (
    frame.width * zoom >= MIN_CONNECTOR_SCREEN_WIDTH && frame.height * zoom >= MIN_CONNECTOR_SCREEN_HEIGHT
  );
}

/**
 * Whether a relation's midpoint label pill should render.
 *
 * Selected or hovered relations always show their label so users can inspect them at any zoom.
 * Resting pills hide below overview zoom (< 50%) and whenever the curve is too short on screen
 * to hold the pill without spilling over the connected cards.
 */
export function showsRelationLabel(options: {
  points: readonly number[];
  labelWidth: number;
  zoom: number;
  active: boolean;
}): boolean {
  if (options.active) return true;
  if (options.zoom < CANVAS_CONTENT_MIN_ZOOM) return false;
  const x0 = options.points[0] ?? 0;
  const y0 = options.points[1] ?? 0;
  const x3 = options.points[options.points.length - 2] ?? x0;
  const y3 = options.points[options.points.length - 1] ?? y0;
  const screenSpan = Math.hypot(x3 - x0, y3 - y0) * options.zoom;
  return screenSpan >= options.labelWidth + RELATION_LABEL_CLEARANCE;
}
