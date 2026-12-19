import { describe, expect, it } from "vitest";

import {
  canvasChromeMetrics,
  showsConnectorControls,
  showsRelationLabel,
  showsSelectionResizeHandles,
} from "../../canvas/core/canvas-chrome-layout";
import { canvasWorldZoomFromPercent } from "../../canvas/core/canvas-zoom";
import { createSpaceNode } from "../../canvas/core/node";
import { connectorControlCenter } from "../../canvas/konva/scene/connector-geometry";
import {
  CANVAS_FREE_RESIZE_ANCHORS,
  CANVAS_PROPORTIONAL_RESIZE_ANCHORS,
  CANVAS_TEXT_RESIZE_ANCHORS,
  isProportionalResizeAnchor,
} from "../../canvas/konva/selection/canvas-resize-anchors";
import { createSpaceNotePayload } from "../../model/tiptap-content";
import { canvasSelectionGap } from "../presentation/selection/canvas-selection-gap";

describe("Konva selection chrome", () => {
  it("projects resize handles from each semantic resize mode", () => {
    expect(CANVAS_PROPORTIONAL_RESIZE_ANCHORS).toEqual([
      "top-left",
      "top-right",
      "bottom-left",
      "bottom-right",
    ]);
    expect(CANVAS_FREE_RESIZE_ANCHORS).toEqual([
      "top-left",
      "top-center",
      "top-right",
      "middle-right",
      "bottom-right",
      "bottom-center",
      "bottom-left",
      "middle-left",
    ]);
    expect(CANVAS_TEXT_RESIZE_ANCHORS).toEqual(["middle-right", "bottom-right", "middle-left"]);
    expect(isProportionalResizeAnchor("width-and-proportional", "bottom-right")).toBe(true);
    expect(isProportionalResizeAnchor("width-and-proportional", "middle-right")).toBe(false);
  });

  it("places connection controls outside every side of the selected node", () => {
    const frame = { x: 100, y: 200, width: 300, height: 180, rotation: 0 };

    expect(connectorControlCenter(frame, "top", 14)).toEqual({ x: 250, y: 186 });
    expect(connectorControlCenter(frame, "right", 14)).toEqual({ x: 414, y: 290 });
    expect(connectorControlCenter(frame, "bottom", 14)).toEqual({ x: 250, y: 394 });
    expect(connectorControlCenter(frame, "left", 14)).toEqual({ x: 86, y: 290 });
  });

  it("keeps Konva.Transformer chrome in screen pixels and scales handle weight down at low zoom", () => {
    const zoom100 = canvasWorldZoomFromPercent(100);
    const zoom50 = canvasWorldZoomFromPercent(50);
    const zoom25 = canvasWorldZoomFromPercent(25);
    const full = canvasChromeMetrics(zoom100);
    const half = canvasChromeMetrics(zoom50);
    const quarter = canvasChromeMetrics(zoom25);

    expect(full.transformer.anchorSize).toBe(9);
    expect(half.transformer.anchorSize).toBeCloseTo(9 * Math.sqrt(0.5));
    expect(quarter.transformer.anchorSize).toBe(5);
    expect(quarter.transformer.anchorSize).toBeLessThan(full.transformer.anchorSize);
    expect(quarter.transformer.borderStrokeWidth).toBe(1);
    expect(quarter.transformer.anchorStrokeWidth).toBeLessThanOrEqual(1.5);
    expect(quarter.resize.size * zoom25).toBeCloseTo(quarter.transformer.anchorSize);
    expect(quarter.resize.strokeWidth * zoom25).toBeCloseTo(quarter.transformer.anchorStrokeWidth);
  });

  it("hides connector controls and tiny-node resize handles when zoomed out", () => {
    const poster = { x: 0, y: 0, width: 240, height: 340 };
    const zoom100 = canvasWorldZoomFromPercent(100);
    const zoom50 = canvasWorldZoomFromPercent(50);
    const zoom25 = canvasWorldZoomFromPercent(25);
    const zoom12 = canvasWorldZoomFromPercent(12);

    expect(showsConnectorControls(poster, zoom100)).toBe(true);
    expect(showsConnectorControls(poster, zoom50)).toBe(true);
    expect(showsConnectorControls(poster, zoom25)).toBe(false);

    const note = createSpaceNode(createSpaceNotePayload("Note"), { x: 0, y: 0 }, "note");
    expect(
      canvasSelectionGap({ node: note, hasGroup: false, bounds: poster, zoom: zoom100 }),
    ).toBeGreaterThan(20);
    expect(canvasSelectionGap({ node: note, hasGroup: false, bounds: poster, zoom: zoom25 })).toBe(12);

    expect(showsSelectionResizeHandles([poster], zoom25)).toBe(true);
    expect(showsSelectionResizeHandles([poster], zoom12)).toBe(false);
    expect(showsSelectionResizeHandles([], zoom100)).toBe(false);
  });

  it("hides resting relation labels at overview zoom or on short lines while keeping active labels", () => {
    const longLine = [0, 0, 100, 0, 200, 0, 300, 0];
    const shortLine = [0, 0, 20, 0, 40, 0, 60, 0];
    const zoom100 = canvasWorldZoomFromPercent(100);
    const zoom25 = canvasWorldZoomFromPercent(25);

    expect(showsRelationLabel({ points: longLine, labelWidth: 48, zoom: zoom100, active: false })).toBe(true);
    expect(showsRelationLabel({ points: shortLine, labelWidth: 48, zoom: zoom100, active: false })).toBe(
      false,
    );
    expect(showsRelationLabel({ points: longLine, labelWidth: 48, zoom: zoom25, active: false })).toBe(false);
    expect(showsRelationLabel({ points: shortLine, labelWidth: 48, zoom: zoom25, active: true })).toBe(true);
  });
});
