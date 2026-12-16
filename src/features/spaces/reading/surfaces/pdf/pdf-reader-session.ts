import { clamp } from "es-toolkit";

import { WORKSPACE_MEMORY_POLICY } from "../../../session/workspace-memory-policy";

import { acquirePdfDocument, cachePdfOutline, releasePdfDocument } from "./pdf-document-cache";
import {
  dispatchPdfFind,
  loadPdfJs,
  type PdfReaderOpening,
  type PdfReaderSession,
  type PdfReaderViewState,
  type PdfSearchMatches,
  type PdfSpreadMode,
} from "./pdf-editor-params";
import { pdfFindAnchor } from "./pdf-find-anchor";
import { loadPdfOutline } from "./pdf-outline";
import { renderPdfPageThumbnail, renderPdfRegionPng } from "./pdf-region-render";
import { createPdfScaleController } from "./pdf-scale";

const FIND_NOT_FOUND = 1;
/**
 * Caps per-page canvas backing store (~8 MB RGBA) while enabling hardware-accelerated Metal/GPU
 * rasterization in WKWebView so PDF pages never block the JS main thread with CPU software fills.
 */
const PDF_MAX_CANVAS_PIXELS = 2_097_152;
/** Pause intermediate page renders while the user is actively flick-scrolling a large PDF. */
const SCROLL_IDLE_RENDER_DELAY_MS = 110;

interface InternalPdfPageView {
  id?: number;
  renderingState?: number;
  cancelRendering?: () => void;
  reset?: (options?: {
    keepZoomLayer?: boolean;
    keepAnnotationLayer?: boolean;
    keepAnnotationEditorLayer?: boolean;
  }) => void;
  pdfPage?: { cleanup?: () => void };
}

interface InternalPdfRenderingQueue {
  renderHighestPriority?: (currentlyVisiblePages?: unknown) => boolean;
}

interface InternalPdfViewer {
  _pages?: InternalPdfPageView[];
  renderingQueue?: InternalPdfRenderingQueue;
}

function scheduleIdle(callback: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(() => callback(), { timeout: 400 });
    return () => cancelIdleCallback(id);
  }
  const timer = setTimeout(callback, 120);
  return () => clearTimeout(timer);
}

/**
 * Opens an immutable PDF in Mozilla pdf.js with scroll-idle rendering gating, active-tab render
 * cancellation, text layer, find controller, bookmark outline, thumbnail & crop renderers, and
 * spread/rotation controls.
 */
export async function openPdfReader(opening: PdfReaderOpening): Promise<PdfReaderSession> {
  const { pdfjs, viewer: components } = await loadPdfJs();
  const eventBus = new components.EventBus();
  const linkService = new components.PDFLinkService({ eventBus });
  const findController = new components.PDFFindController({ eventBus, linkService });

  let sessionActive = opening.active ?? true;
  let scrolling = false;
  let scrollIdleTimer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  // pdfjs-dist v6 creates its own internal PDFRenderingQueue when omitted from options;
  // do not construct `components.PDFRenderingQueue` directly as it is not exported in v6.
  const viewer = new components.PDFViewer({
    container: opening.container,
    viewer: opening.viewer,
    eventBus,
    linkService,
    findController,
    removePageBorders: true,
    maxCanvasPixels: PDF_MAX_CANVAS_PIXELS,
    enableHWA: true,
    annotationMode: pdfjs.AnnotationMode.ENABLE,
    annotationEditorMode: pdfjs.AnnotationEditorType.NONE,
  });
  linkService.setViewer(viewer);

  const internalViewer = viewer as unknown as InternalPdfViewer;
  const renderingQueue = internalViewer.renderingQueue;
  if (renderingQueue && typeof renderingQueue.renderHighestPriority === "function") {
    const baseRenderHighestPriority = renderingQueue.renderHighestPriority.bind(renderingQueue);
    renderingQueue.renderHighestPriority = (currentlyVisiblePages?: unknown) => {
      // Yield the main thread & shared worker while inactive or during active high-speed scrolling.
      if (closed || !sessionActive || scrolling) return false;
      return baseRenderHighestPriority(currentlyVisiblePages);
    };
  }

  function resumeRendering() {
    if (closed || !sessionActive) return;
    viewer.update();
    renderingQueue?.renderHighestPriority?.();
  }

  function cancelPendingPageRenders() {
    const pages = internalViewer._pages;
    if (!pages) return;
    for (const pageView of pages) {
      // RenderingStates.RUNNING === 2 in pdf.js
      if (pageView && pageView.renderingState === 2) {
        pageView.cancelRendering?.();
      }
    }
  }

  /** Reclaim offscreen page canvases & page resources far from the viewport on large PDFs. */
  function cleanupDistantPages(
    centerPage: number,
    radius: number = WORKSPACE_MEMORY_POLICY.pdfOffscreenPageRadius,
  ) {
    const pages = internalViewer._pages;
    if (!pages || pages.length <= radius * 2 + 1) return;
    for (let index = 0; index < pages.length; index += 1) {
      const pageView = pages[index];
      if (!pageView) continue;
      const pageNumber = pageView.id ?? index + 1;
      if (Math.abs(pageNumber - centerPage) <= radius) continue;
      // RenderingStates.FINISHED === 3 in pdf.js
      if (pageView.renderingState === 3) {
        pageView.reset?.({
          keepZoomLayer: false,
          keepAnnotationLayer: false,
          keepAnnotationEditorLayer: false,
        });
        pageView.pdfPage?.cleanup?.();
      }
    }
  }

  function handleContainerScroll() {
    if (closed || !sessionActive) return;
    scrolling = true;
    if (scrollIdleTimer !== undefined) clearTimeout(scrollIdleTimer);
    scrollIdleTimer = setTimeout(() => {
      scrollIdleTimer = undefined;
      scrolling = false;
      cleanupDistantPages(viewer.currentPageNumber || 1);
      resumeRendering();
    }, SCROLL_IDLE_RENDER_DELAY_MS);
  }

  opening.container.addEventListener("scroll", handleContainerScroll, { passive: true });

  const { doc, cachedOutline } = await acquirePdfDocument(pdfjs, opening.url);

  const passage = opening.passage?.replace(/\s+/g, " ").trim();
  let anchor = passage ? pdfFindAnchor(passage) : undefined;
  const scale = createPdfScaleController(opening.container, viewer, sessionActive);
  const outlineAbort = new AbortController();
  let cancelIdleOutline: (() => void) | undefined;
  let outlineRequested = false;

  function requestOutlineOnce() {
    if (outlineRequested || closed) return;
    outlineRequested = true;
    if (cachedOutline) {
      opening.onOutline?.(cachedOutline);
      return;
    }
    cancelIdleOutline = scheduleIdle(() => {
      cancelIdleOutline = undefined;
      if (closed || outlineAbort.signal.aborted) return;
      void loadPdfOutline(doc, outlineAbort.signal).then((entries) => {
        if (closed || outlineAbort.signal.aborted) return;
        cachePdfOutline(opening.url, entries);
        opening.onOutline?.(entries);
      });
    });
  }

  function applyViewState(viewState: PdfReaderViewState) {
    if (viewState.spreadMode !== undefined && viewer.spreadMode !== viewState.spreadMode) {
      viewer.spreadMode = viewState.spreadMode;
    }
    if (viewState.rotation !== undefined && viewer.pagesRotation !== viewState.rotation) {
      viewer.pagesRotation = viewState.rotation;
    }
    if (viewState.scalePercent !== undefined) scale.setScalePercent(viewState.scalePercent);
    viewer.currentPageNumber = clamp(viewState.page, 1, doc.numPages);
    if (viewState.scrollTop !== undefined) {
      const targetScrollTop = viewState.scrollTop;
      requestAnimationFrame(() => {
        if (!closed) opening.container.scrollTop = targetScrollTop;
      });
    }
  }

  eventBus.on(
    "updatefindcontrolstate",
    ({ state, matchesCount }: { state: number; matchesCount?: PdfSearchMatches }) => {
      if (matchesCount) opening.onMatches?.(matchesCount);
      if (state !== FIND_NOT_FOUND || !anchor || anchor === passage) return;
      const query = anchor;
      anchor = undefined;
      dispatchPdfFind(eventBus, query);
    },
  );
  eventBus.on("updatefindmatchescount", ({ matchesCount }: { matchesCount: PdfSearchMatches }) => {
    opening.onMatches?.(matchesCount);
  });
  let cancelIdlePageCleanup: (() => void) | undefined;
  eventBus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => {
    opening.onPageChange(pageNumber, doc.numPages);
    cancelIdlePageCleanup?.();
    cancelIdlePageCleanup = scheduleIdle(() => {
      cancelIdlePageCleanup = undefined;
      if (!closed && sessionActive && !scrolling) cleanupDistantPages(pageNumber);
    });
  });
  eventBus.on("pagerendered", ({ pageNumber }: { pageNumber: number }) => {
    opening.onPageRendered?.(pageNumber);
    requestOutlineOnce();
  });
  eventBus.on("annotationlayerrendered", ({ pageNumber }: { pageNumber: number }) =>
    opening.onAnnotationLayerRendered?.(pageNumber),
  );
  eventBus.on("scalechanging", ({ scale: nextScale }: { scale: number }) =>
    opening.onScaleChange?.(Math.round(nextScale * 100)),
  );
  eventBus.on("pagesinit", () => {
    if (closed) return;
    if (opening.initialViewState) {
      scale.markReady(opening.initialViewState.scalePercent === undefined);
      applyViewState(opening.initialViewState);
    } else {
      viewer.currentPageNumber = clamp(opening.page, 1, doc.numPages);
      scale.markReady(true);
    }
    opening.onPageChange(viewer.currentPageNumber, doc.numPages);
    opening.onScaleChange?.(Math.round(viewer.currentScale * 100));
    if (passage) dispatchPdfFind(eventBus, passage);
  });

  viewer.setDocument(doc);
  linkService.setDocument(doc);

  return {
    setActive(active) {
      sessionActive = active;
      scale.setActive(active);
      if (!active) {
        if (scrollIdleTimer !== undefined) {
          clearTimeout(scrollIdleTimer);
          scrollIdleTimer = undefined;
        }
        scrolling = false;
        cancelPendingPageRenders();
        // Keep only current page ±1 warm for instant switch-back; free all other canvases immediately.
        cleanupDistantPages(viewer.currentPageNumber || 1, 1);
      } else {
        resumeRendering();
      }
    },
    goToPage: (page) => {
      viewer.currentPageNumber = clamp(page, 1, doc.numPages);
    },
    navigate(page, nextPassage) {
      viewer.currentPageNumber = clamp(page, 1, doc.numPages);
      const normalized = nextPassage?.replace(/\s+/g, " ").trim();
      anchor = normalized ? pdfFindAnchor(normalized) : undefined;
      if (normalized) dispatchPdfFind(eventBus, normalized);
    },
    zoom: (direction) => scale.zoom(direction),
    resetFit: () => scale.resetFit(),
    fitWidth: () => scale.fitWidth(),
    fitPage: () => scale.fitPage(),
    setSpreadMode: (mode) => {
      viewer.spreadMode = mode;
      scale.refit();
    },
    rotate: (delta) => {
      viewer.pagesRotation = (viewer.pagesRotation + delta + 360) % 360;
      scale.refit();
    },
    captureViewState(): PdfReaderViewState {
      const spread = (
        viewer.spreadMode === 1 || viewer.spreadMode === 2 ? viewer.spreadMode : 0
      ) as PdfSpreadMode;
      return {
        kind: "pdf",
        page: Math.max(1, viewer.currentPageNumber || 1),
        scalePercent: Math.round(viewer.currentScale * 100),
        spreadMode: spread,
        rotation: viewer.pagesRotation,
        scrollTop: Math.max(0, Math.round(opening.container.scrollTop)),
      };
    },
    restoreViewState(viewState) {
      applyViewState(viewState);
    },
    find(query, direction) {
      anchor = undefined;
      if (!query.trim()) {
        dispatchPdfFind(eventBus, "");
        opening.onMatches?.({ current: 0, total: 0 });
        return;
      }
      dispatchPdfFind(eventBus, query, {
        type: direction ? "again" : "",
        findPrevious: direction === "prev",
        highlightAll: true,
      });
    },
    clearFind() {
      anchor = undefined;
      dispatchPdfFind(eventBus, "");
      opening.onMatches?.({ current: 0, total: 0 });
    },
    renderThumbnail: (page, canvas, width, signal) =>
      renderPdfPageThumbnail(doc, page, canvas, width, signal),
    renderRegionPng: (page, rect) =>
      renderPdfRegionPng(doc, page, rect, {
        rotation: viewer.pagesRotation,
        viewerScale: viewer.currentScale,
      }),
    async close() {
      if (closed) return;
      closed = true;
      sessionActive = false;
      if (scrollIdleTimer !== undefined) {
        clearTimeout(scrollIdleTimer);
        scrollIdleTimer = undefined;
      }
      opening.container.removeEventListener("scroll", handleContainerScroll);
      cancelPendingPageRenders();
      cancelIdlePageCleanup?.();
      cancelIdlePageCleanup = undefined;
      cancelIdleOutline?.();
      cancelIdleOutline = undefined;
      outlineAbort.abort();
      scale.dispose();
      viewer.cleanup();
      viewer.setDocument(null);
      linkService.setDocument(null);
      releasePdfDocument(opening.url);
    },
  };
}
