import { describe, expect, it, vi } from "vitest";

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

  it("ignores scrollbar-induced clientWidth changes when the layout border-box width is unchanged", () => {
    const container = {
      offsetWidth: 424,
      offsetHeight: 700,
      clientWidth: 424,
      clientHeight: 700,
    } as HTMLElement;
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
      expect(viewer.currentScale).toBeCloseTo(0.5, 4);

      // Simulate a vertical scrollbar appearing (shrinking clientWidth while offsetWidth stays 424).
      Object.defineProperty(container, "clientWidth", { value: 409, configurable: true });
      controller.refit();
      expect(viewer.currentScale).toBeCloseTo(0.5, 4);
    } finally {
      controller.dispose();
    }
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

  it("debounces continuous container resize events so splitter drags do not re-rasterize every frame", () => {
    vi.useFakeTimers();
    let resizeCallback: (() => void) | undefined;
    const originalResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) {
        resizeCallback = () => cb([], this as unknown as ResizeObserver);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    } as unknown as typeof ResizeObserver;

    try {
      let width = 824;
      const container = {
        get offsetWidth() {
          return width;
        },
        offsetHeight: 700,
        get clientWidth() {
          return width;
        },
        clientHeight: 700,
      } as unknown as HTMLElement;
      let scaleWrites = 0;
      let scale = 1;
      const viewer = {
        currentPageNumber: 1,
        get currentScale() {
          return scale;
        },
        set currentScale(next: number) {
          scale = next;
          scaleWrites += 1;
        },
        currentScaleValue: "1",
        spreadMode: 0,
        getPageView: () => ({ width: 800 * scale, scale }),
      };

      const controller = createPdfScaleController(container, viewer);
      try {
        controller.markReady();
        scaleWrites = 0;

        width = 700;
        resizeCallback?.();
        vi.advanceTimersByTime(50);
        width = 600;
        resizeCallback?.();
        vi.advanceTimersByTime(50);
        width = 424;
        resizeCallback?.();
        expect(scaleWrites).toBe(0);

        vi.advanceTimersByTime(230);
        expect(scaleWrites).toBe(1);
        expect(scale).toBeCloseTo(0.5, 4);
      } finally {
        controller.dispose();
      }
    } finally {
      globalThis.ResizeObserver = originalResizeObserver;
      vi.useRealTimers();
    }
  });
});
