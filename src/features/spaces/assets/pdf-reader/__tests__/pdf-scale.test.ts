import { describe, expect, it } from "vitest";

import { computePdfAutoFitScale, createPdfScaleController } from "../pdf-scale";

describe("pdf automatic fit scale", () => {
  it("scales down to fit narrow viewports and caps automatic fit at 100% in wide viewports", () => {
    expect(
      computePdfAutoFitScale({ containerWidth: 424, pageWidthAtUnitScale: 800, spreadMode: 0 }),
    ).toBeCloseTo(0.5, 4);
    expect(computePdfAutoFitScale({ containerWidth: 1200, pageWidthAtUnitScale: 800, spreadMode: 0 })).toBe(
      1,
    );
    expect(
      computePdfAutoFitScale({ containerWidth: 1224, pageWidthAtUnitScale: 800, spreadMode: 1 }),
    ).toBeCloseTo(0.75, 4);
  });

  it("allows explicit user zoom and fit-width to exceed 100% while resetFit caps at 100%", () => {
    const container = { clientWidth: 1200, clientHeight: 900 } as HTMLElement;
    const viewer = {
      currentPageNumber: 1,
      currentScale: 1,
      currentScaleValue: "1",
      spreadMode: 0,
      getPageView: () => ({ width: 800 * viewer.currentScale, scale: viewer.currentScale }),
    };

    const controller = createPdfScaleController(container, viewer);
    try {
      controller.markReady();
      expect(viewer.currentScale).toBe(1);

      controller.zoom(1);
      expect(viewer.currentScale).toBeGreaterThan(1);

      controller.fitWidth();
      expect(viewer.currentScaleValue).toBe("page-width");

      controller.resetFit();
      expect(viewer.currentScale).toBe(1);
    } finally {
      controller.dispose();
    }
  });
});
