import { clamp } from "es-toolkit";

import type { PdfSpreadMode } from "./pdf-editor-params";

const PDF_MIN_SCALE = 0.25;
const PDF_MAX_SCALE = 5;
const PDF_MAX_AUTO_FIT_SCALE = 1;
const PDF_AUTO_FIT_GUTTER = 24;
const PDF_ZOOM_STEP = 1.15;
const PDF_SCALE_EPSILON = 0.001;
const PDF_RESIZE_DEBOUNCE_MS = 220;

type PdfFitMode = "auto" | "page-width" | "page-fit";

interface PdfScaleViewer {
  currentPageNumber: number;
  currentScale: number;
  currentScaleValue: string;
  spreadMode: number;
  getPageView(index: number): { width: number; scale: number } | undefined;
}

/**
 * Measures the layout box rather than `clientWidth`/`clientHeight` so showing or hiding a vertical
 * scrollbar inside the scroll container cannot feed back into auto-fit scale calculations.
 */
function layoutWidth(container: HTMLElement): number {
  return container.offsetWidth || container.clientWidth;
}

function layoutHeight(container: HTMLElement): number {
  return container.offsetHeight || container.clientHeight;
}

/**
 * Computes automatic width-fit scale for PDF pages without exceeding 100% (1.0).
 * Explicit user zoom / fit-width actions remain unrestricted up to `PDF_MAX_SCALE`.
 */
export function computePdfAutoFitScale(params: {
  containerWidth: number;
  pageWidthAtUnitScale: number;
  spreadMode: PdfSpreadMode;
}): number {
  const spreadFactor = params.spreadMode === 0 ? 1 : 2;
  const available = Math.max(0, params.containerWidth - PDF_AUTO_FIT_GUTTER);
  if (available <= 0 || params.pageWidthAtUnitScale <= 0) return PDF_MAX_AUTO_FIT_SCALE;
  return clamp(
    available / (params.pageWidthAtUnitScale * spreadFactor),
    PDF_MIN_SCALE,
    PDF_MAX_AUTO_FIT_SCALE,
  );
}

/** Owns PDF scale transitions and resize-driven re-fitting without exceeding 100% automatically. */
export function createPdfScaleController(
  container: HTMLElement,
  viewer: PdfScaleViewer,
  initialState: "active" | "inactive" = "active",
) {
  let fitMode: PdfFitMode | undefined = "auto";
  let pagesReady = false;
  let active = initialState === "active";
  let pendingRefitOnActivate = false;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let lastWidth = layoutWidth(container);
  let lastHeight = layoutHeight(container);

  function cancelPendingResize() {
    if (resizeTimer === undefined) return;
    clearTimeout(resizeTimer);
    resizeTimer = undefined;
  }

  function apply() {
    cancelPendingResize();
    if (!fitMode) return;
    if (fitMode !== "auto") {
      viewer.currentScaleValue = fitMode;
      return;
    }
    const pageView = viewer.getPageView(Math.max(0, viewer.currentPageNumber - 1));
    const unitWidth = pageView && pageView.scale > 0 ? pageView.width / pageView.scale : 0;
    const nextScale = computePdfAutoFitScale({
      containerWidth: layoutWidth(container),
      pageWidthAtUnitScale: unitWidth,
      spreadMode: viewer.spreadMode as PdfSpreadMode,
    });
    if (Math.abs(nextScale - viewer.currentScale) >= PDF_SCALE_EPSILON) {
      viewer.currentScale = nextScale;
    }
  }

  function handleResize() {
    if (!pagesReady || !fitMode) return;
    if (!active) {
      cancelPendingResize();
      pendingRefitOnActivate = true;
      return;
    }
    const width = layoutWidth(container);
    const height = layoutHeight(container);
    if (width <= 0 || height <= 0) return;
    const widthChanged = Math.abs(width - lastWidth) >= 4;
    const heightChanged = fitMode === "page-fit" && Math.abs(height - lastHeight) >= 4;
    if (!widthChanged && !heightChanged) return;
    lastWidth = width;
    lastHeight = height;
    // Debounce splitter/window drags so pdf.js does not cancel and re-rasterize pages every frame.
    cancelPendingResize();
    resizeTimer = setTimeout(() => {
      resizeTimer = undefined;
      if (active) apply();
      else pendingRefitOnActivate = true;
    }, PDF_RESIZE_DEBOUNCE_MS);
  }

  const resizeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(handleResize);
  resizeObserver?.observe(container, { box: "border-box" });

  function setFit(mode: PdfFitMode) {
    fitMode = mode;
    lastWidth = layoutWidth(container);
    lastHeight = layoutHeight(container);
    apply();
  }

  return {
    setActive(nextActive: boolean) {
      if (active === nextActive) return;
      active = nextActive;
      if (!active) {
        cancelPendingResize();
        return;
      }
      if (pendingRefitOnActivate) {
        pendingRefitOnActivate = false;
        handleResize();
      }
    },
    markReady(applyAutoFit = true) {
      pagesReady = true;
      if (applyAutoFit) setFit("auto");
    },
    zoom(direction: 1 | -1) {
      cancelPendingResize();
      fitMode = undefined;
      const scale = viewer.currentScale * PDF_ZOOM_STEP ** direction;
      viewer.currentScale = clamp(scale, PDF_MIN_SCALE, PDF_MAX_SCALE);
    },
    setScalePercent(percent: number) {
      cancelPendingResize();
      fitMode = undefined;
      viewer.currentScale = clamp(percent / 100, PDF_MIN_SCALE, PDF_MAX_SCALE);
    },
    resetFit: () => setFit("auto"),
    fitWidth: () => setFit("page-width"),
    fitPage: () => setFit("page-fit"),
    refit: apply,
    dispose() {
      resizeObserver?.disconnect();
      cancelPendingResize();
      pagesReady = false;
      pendingRefitOnActivate = false;
    },
  };
}
