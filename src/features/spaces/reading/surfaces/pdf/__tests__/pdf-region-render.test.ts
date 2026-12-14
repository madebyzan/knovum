import { describe, expect, it, vi } from "vitest";

import { renderPdfRegionPng, resolvePdfRegionRenderPlan } from "../pdf-region-render";

describe("resolvePdfRegionRenderPlan", () => {
  it("renders full-page regions at HiDPI scale without exceeding pixel budgets", () => {
    const plan = resolvePdfRegionRenderPlan({
      pageWidth: 612,
      pageHeight: 792,
      rect: { x: 0, y: 0, width: 1, height: 1 },
      devicePixelRatio: 2,
      viewerScale: 1,
    });

    expect(plan.scale).toBeGreaterThanOrEqual(4);
    expect(plan.width).toBeGreaterThanOrEqual(2400);
    expect(plan.height).toBeGreaterThanOrEqual(3100);
    expect(plan.width * plan.height).toBeLessThanOrEqual(12_000_000);
    expect(plan.offsetX).toBe(0);
    expect(plan.offsetY).toBe(0);
  });

  it("boosts effective DPI for small dense crop regions up to 6x", () => {
    const plan = resolvePdfRegionRenderPlan({
      pageWidth: 612,
      pageHeight: 792,
      rect: { x: 0.25, y: 0.4, width: 0.2, height: 0.12 },
      devicePixelRatio: 2,
      viewerScale: 1,
    });

    expect(plan.scale).toBe(6);
    expect(plan.width).toBeGreaterThanOrEqual(730);
    expect(plan.height).toBeGreaterThanOrEqual(570);
    expect(plan.offsetX).toBeGreaterThan(0);
    expect(plan.offsetY).toBeGreaterThan(0);
  });

  it("honors higher viewer zoom on Retina displays", () => {
    const zoomedOut = resolvePdfRegionRenderPlan({
      pageWidth: 612,
      pageHeight: 792,
      rect: { x: 0.1, y: 0.1, width: 0.8, height: 0.5 },
      devicePixelRatio: 2,
      viewerScale: 1,
    });
    const zoomedIn = resolvePdfRegionRenderPlan({
      pageWidth: 612,
      pageHeight: 792,
      rect: { x: 0.1, y: 0.1, width: 0.8, height: 0.5 },
      devicePixelRatio: 2,
      viewerScale: 1.75,
    });

    expect(zoomedIn.scale).toBeGreaterThan(zoomedOut.scale);
    expect(zoomedIn.width).toBeGreaterThan(zoomedOut.width);
  });

  it("clamps oversized pages inside safe WebView canvas edge and pixel budgets", () => {
    const plan = resolvePdfRegionRenderPlan({
      pageWidth: 3000,
      pageHeight: 4000,
      rect: { x: 0, y: 0, width: 1, height: 1 },
      devicePixelRatio: 3,
      viewerScale: 2,
    });

    expect(plan.width).toBeLessThanOrEqual(4096);
    expect(plan.height).toBeLessThanOrEqual(4096);
    expect(plan.width * plan.height).toBeLessThanOrEqual(12_000_000);
  });
});

describe("renderPdfRegionPng", () => {
  it("renders directly into a crop-sized canvas with translated PDF.js transform", async () => {
    const fillRect = vi.fn<() => void>();
    const fakeContext = { fillStyle: "", fillRect } as unknown as CanvasRenderingContext2D;
    const createdCanvases: HTMLCanvasElement[] = [];
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
      const element = originalCreateElement(tagName);
      if (tagName === "canvas") {
        const canvas = element as HTMLCanvasElement;
        vi.spyOn(canvas, "getContext").mockReturnValue(fakeContext);
        vi.spyOn(canvas, "toBlob").mockImplementation((cb) => {
          cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));
        });
        createdCanvases.push(canvas);
      }
      return element;
    }) as typeof document.createElement);

    const render = vi.fn<
      (params: { canvasContext: unknown; canvas: unknown; transform?: number[] }) => {
        promise: Promise<void>;
      }
    >(() => ({ promise: Promise.resolve() }));
    const getViewport = vi.fn<
      (options: { scale: number; rotation?: number }) => { width: number; height: number }
    >(({ scale }) => ({ width: 612 * scale, height: 792 * scale }));
    const fakeDoc = {
      getPage: vi.fn<() => Promise<unknown>>().mockResolvedValue({
        rotate: 90,
        getViewport,
        render,
      }),
    };

    try {
      const crop = await renderPdfRegionPng(
        fakeDoc as never,
        1,
        { x: 0.25, y: 0.25, width: 0.25, height: 0.25 },
        { rotation: 90, viewerScale: 1.5 },
      );

      // Direct crop rendering allocates exactly ONE canvas and releases its backing store afterward.
      expect(createdCanvases).toHaveLength(1);
      expect(crop.bytes).toEqual(new Uint8Array([137, 80, 78, 71]));
      expect(crop.width).toBeGreaterThan(0);
      expect(crop.height).toBeGreaterThan(0);
      expect(fillRect).toHaveBeenCalledWith(0, 0, crop.width, crop.height);
      expect(createdCanvases[0]!.width).toBe(0);
      expect(createdCanvases[0]!.height).toBe(0);
      expect(getViewport).toHaveBeenCalledWith({ scale: 1, rotation: 180 });
      expect(render).toHaveBeenCalledWith(
        expect.objectContaining({
          canvasContext: fakeContext,
          canvas: createdCanvases[0],
          transform: [1, 0, 0, 1, expect.any(Number), expect.any(Number)],
        }),
      );
      const callArgs = render.mock.calls[0]?.[0];
      expect(callArgs?.transform?.[4]).toBeLessThan(0);
      expect(callArgs?.transform?.[5]).toBeLessThan(0);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
