import { describe, expect, it } from "vitest";

import { showsNodeContent } from "../../engine-konva/scene/content-legibility";
import { CANVAS_REFERENCE_ZOOM, canvasDisplayZoomPercent, canvasWorldZoomFromPercent } from "../canvas-zoom";
import { canvasPreviewPolicy } from "../preview/policy";

describe("canvas reference zoom scale", () => {
  it("maps 100% display zoom to the spatial reference world scale and round-trips presets", () => {
    expect(canvasWorldZoomFromPercent(100)).toBe(CANVAS_REFERENCE_ZOOM);
    expect(canvasDisplayZoomPercent(CANVAS_REFERENCE_ZOOM)).toBe(100);
    for (const preset of [25, 50, 75, 100, 125, 200]) {
      expect(canvasDisplayZoomPercent(canvasWorldZoomFromPercent(preset))).toBe(preset);
    }
  });

  it("keeps full rich previews at 100% and readable node content down to 50% display zoom", () => {
    expect(canvasPreviewPolicy(canvasDisplayZoomPercent(CANVAS_REFERENCE_ZOOM), 20).level).toBe("full");
    expect(showsNodeContent(canvasWorldZoomFromPercent(100))).toBe(true);
    expect(showsNodeContent(canvasWorldZoomFromPercent(50))).toBe(true);
    expect(showsNodeContent(canvasWorldZoomFromPercent(25))).toBe(false);
  });
});
