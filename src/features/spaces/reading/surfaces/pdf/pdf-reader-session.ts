import { clamp } from "es-toolkit";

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
import { createPdfRenderScheduler, scheduleIdle } from "./pdf-render-scheduler";
import { createPdfScaleController } from "./pdf-scale";

const FIND_NOT_FOUND = 1;
/**
 * Desktop-grade per-page canvas pixel cap (16 MP, matching Mozilla's desktop PDF viewer default).
 * Keeps full 2x Retina pages below pdf.js's restricted-scaling threshold up to ~200% zoom so
 * pages render crisply in one pass instead of downgrading to blurry half-res + detail-canvas
 * pop-in on every scroll.
 */
const PDF_MAX_CANVAS_PIXELS = 16_777_216;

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
  const initialActive = opening.active ?? true;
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
    annotationMode: pdfjs.AnnotationMode.ENABLE,
    annotationEditorMode: pdfjs.AnnotationEditorType.NONE,
  });
  linkService.setViewer(viewer);

  const { doc, cachedOutline } = await acquirePdfDocument(pdfjs, opening.url);
  let scheduler: ReturnType<typeof createPdfRenderScheduler> | undefined;
  let scale: ReturnType<typeof createPdfScaleController> | undefined;
  try {
    scheduler = createPdfRenderScheduler(
      opening.container,
      viewer as unknown as Parameters<typeof createPdfRenderScheduler>[1],
      initialActive ? "active" : "inactive",
    );

    const passage = opening.passage?.replace(/\s+/g, " ").trim();
    let anchor = passage ? pdfFindAnchor(passage) : undefined;
    scale = createPdfScaleController(opening.container, viewer, initialActive ? "active" : "inactive");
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
          if (closed || outlineAbort.signal.aborted) return undefined;
          cachePdfOutline(opening.url, entries);
          opening.onOutline?.(entries);
          return undefined;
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
      if (viewState.scalePercent !== undefined) {
        scale!.setScalePercent(viewState.scalePercent);
      }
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
    eventBus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => {
      opening.onPageChange(pageNumber, doc.numPages);
      scheduler!.schedulePageCleanup(pageNumber);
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
        scale!.markReady(opening.initialViewState.scalePercent === undefined);
        applyViewState(opening.initialViewState);
      } else {
        viewer.currentPageNumber = clamp(opening.page, 1, doc.numPages);
        scale!.markReady(true);
      }
      opening.onPageChange(viewer.currentPageNumber, doc.numPages);
      opening.onScaleChange?.(Math.round(viewer.currentScale * 100));
      if (passage) dispatchPdfFind(eventBus, passage);
    });

    viewer.setDocument(doc);
    linkService.setDocument(doc);

    const activeScheduler = scheduler;
    const activeScale = scale;

    return {
      setActive(active) {
        activeScale.setActive(active);
        activeScheduler.setActive(active);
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
      zoom: (direction) => activeScale.zoom(direction),
      resetFit: () => activeScale.resetFit(),
      fitWidth: () => activeScale.fitWidth(),
      fitPage: () => activeScale.fitPage(),
      setSpreadMode: (mode) => {
        viewer.spreadMode = mode;
        activeScale.refit();
      },
      rotate: (delta) => {
        viewer.pagesRotation = (viewer.pagesRotation + delta + 360) % 360;
        activeScale.refit();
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
      renderThumbnail: (pageNumber, canvas, targetWidth, signal) =>
        renderPdfPageThumbnail(doc, { pageNumber, canvas, targetWidth }, signal),
      renderRegionPng: (page, rect) =>
        renderPdfRegionPng(doc, page, rect, {
          rotation: viewer.pagesRotation,
          viewerScale: viewer.currentScale,
        }),
      async close() {
        if (closed) return;
        closed = true;
        activeScheduler.dispose();
        cancelIdleOutline?.();
        cancelIdleOutline = undefined;
        outlineAbort.abort();
        activeScale.dispose();
        viewer.cleanup();
        viewer.setDocument(null);
        linkService.setDocument(null);
        releasePdfDocument(opening.url);
      },
    };
  } catch (error) {
    scheduler?.dispose();
    scale?.dispose();
    viewer.cleanup();
    viewer.setDocument(null);
    linkService.setDocument(null);
    releasePdfDocument(opening.url);
    throw error;
  }
}
