import { clamp } from "es-toolkit";

import {
  dispatchPdfFind,
  loadPdfJs,
  PDF_RESOURCES,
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
/** Caps per-page GPU canvas backing store (~2048x2048) so Retina WKWebView stays responsive on multi-page PDFs. */
const PDF_MAX_CANVAS_PIXELS = 4_194_304;

/**
 * Opens an immutable PDF in Mozilla pdf.js with text layer, find controller, bookmark outline,
 * thumbnail & crop renderers, and spread/rotation controls. Annotations live in Knovum's SQLite
 * overlay rather than mutating the PDF binary on disk.
 */
export async function openPdfReader(opening: PdfReaderOpening): Promise<PdfReaderSession> {
  const { pdfjs, viewer: components } = await loadPdfJs();
  const eventBus = new components.EventBus();
  const linkService = new components.PDFLinkService({ eventBus });
  const findController = new components.PDFFindController({ eventBus, linkService });
  const viewer = new components.PDFViewer({
    container: opening.container,
    viewer: opening.viewer,
    eventBus,
    linkService,
    findController,
    removePageBorders: true,
    maxCanvasPixels: PDF_MAX_CANVAS_PIXELS,
    annotationEditorMode: pdfjs.AnnotationEditorType.NONE,
  });
  linkService.setViewer(viewer);

  const task = pdfjs.getDocument({
    url: opening.url,
    cMapUrl: `${PDF_RESOURCES}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDF_RESOURCES}/standard_fonts/`,
    wasmUrl: `${PDF_RESOURCES}/wasm/`,
    iccUrl: `${PDF_RESOURCES}/iccs/`,
    enableXfa: false,
  });
  const doc = await task.promise;

  const passage = opening.passage?.replace(/\s+/g, " ").trim();
  let anchor = passage ? pdfFindAnchor(passage) : undefined;
  const scale = createPdfScaleController(opening.container, viewer);
  let outlineRequested = false;

  function requestOutlineOnce() {
    if (outlineRequested) return;
    outlineRequested = true;
    void loadPdfOutline(doc).then((entries) => opening.onOutline?.(entries));
  }

  function applyViewState(viewState: PdfReaderViewState) {
    if (viewState.spreadMode !== undefined) viewer.spreadMode = viewState.spreadMode;
    if (viewState.rotation !== undefined) viewer.pagesRotation = viewState.rotation;
    if (viewState.scalePercent !== undefined) scale.setScalePercent(viewState.scalePercent);
    viewer.currentPageNumber = clamp(viewState.page, 1, doc.numPages);
    if (viewState.scrollTop !== undefined) {
      const targetScrollTop = viewState.scrollTop;
      requestAnimationFrame(() => {
        opening.container.scrollTop = targetScrollTop;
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
  eventBus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) =>
    opening.onPageChange(pageNumber, doc.numPages),
  );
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
    const page = clamp(opening.initialViewState?.page ?? opening.page, 1, doc.numPages);
    viewer.currentPageNumber = page;
    const hasExplicitScale = opening.initialViewState?.scalePercent !== undefined;
    scale.markReady(!hasExplicitScale);
    if (opening.initialViewState) applyViewState(opening.initialViewState);
    opening.onPageChange(viewer.currentPageNumber, doc.numPages);
    opening.onScaleChange?.(Math.round(viewer.currentScale * 100));
    if (passage) dispatchPdfFind(eventBus, passage);
  });

  viewer.setDocument(doc);
  linkService.setDocument(doc);

  return {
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
    renderThumbnail: (page, canvas, width) => renderPdfPageThumbnail(doc, page, canvas, width),
    renderRegionPng: (page, rect) =>
      renderPdfRegionPng(doc, page, rect, {
        rotation: viewer.pagesRotation,
        viewerScale: viewer.currentScale,
      }),
    async close() {
      scale.dispose();
      viewer.setDocument(null);
      linkService.setDocument(null);
      await task.destroy();
    },
  };
}
