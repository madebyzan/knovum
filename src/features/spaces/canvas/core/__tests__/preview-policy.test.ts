import { describe, expect, it } from "vitest";

import { canvasPreviewPolicy, PREVIEW_POLICY_BY_LEVEL, richPreviewZoomThreshold } from "../preview-policy";

describe("spaces preview policy", () => {
  it("raises the rich-preview threshold as the canvas grows", () => {
    expect(richPreviewZoomThreshold(100)).toBe(85);
    expect(richPreviewZoomThreshold(400)).toBe(92);
    expect(richPreviewZoomThreshold(800)).toBe(102);
    expect(richPreviewZoomThreshold(1_500)).toBe(115);
  });

  it("keeps large zoomed-out canvases lightweight", () => {
    expect(canvasPreviewPolicy(101, 900).level).toBe("standard");
    expect(canvasPreviewPolicy(102, 900).level).toBe("full");
  });

  it("assigns distinct reachable tiers across mounted zoom levels", () => {
    expect(canvasPreviewPolicy(55, 100)).toEqual(PREVIEW_POLICY_BY_LEVEL.compact);
    expect(canvasPreviewPolicy(70, 100)).toEqual(PREVIEW_POLICY_BY_LEVEL.standard);
    expect(canvasPreviewPolicy(85, 100)).toEqual(PREVIEW_POLICY_BY_LEVEL.full);
    expect(canvasPreviewPolicy(75, 900)).toEqual(PREVIEW_POLICY_BY_LEVEL.compact);
    expect(canvasPreviewPolicy(85, 900)).toEqual(PREVIEW_POLICY_BY_LEVEL.standard);
  });
});
