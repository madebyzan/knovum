import { describe, expect, it } from "vitest";

import { canvasPreviewPolicy, PREVIEW_POLICY_BY_LEVEL, richPreviewZoomThreshold } from "../preview-policy";

describe("spaces preview policy", () => {
  it("raises the rich-preview threshold as the canvas grows", () => {
    expect(richPreviewZoomThreshold(100)).toBe(85);
    expect(richPreviewZoomThreshold(400)).toBe(92);
    expect(richPreviewZoomThreshold(800)).toBe(102);
    expect(richPreviewZoomThreshold(1_500)).toBe(115);
  });

  it("keeps mounted DOM card previews zoom-invariant across all zoom levels and densities", () => {
    expect(canvasPreviewPolicy(50, 100)).toEqual(PREVIEW_POLICY_BY_LEVEL.full);
    expect(canvasPreviewPolicy(65, 100)).toEqual(PREVIEW_POLICY_BY_LEVEL.full);
    expect(canvasPreviewPolicy(85, 100)).toEqual(PREVIEW_POLICY_BY_LEVEL.full);
    expect(canvasPreviewPolicy(101, 900)).toEqual(PREVIEW_POLICY_BY_LEVEL.full);
    expect(canvasPreviewPolicy(200, 1_500)).toEqual(PREVIEW_POLICY_BY_LEVEL.full);
  });
});
