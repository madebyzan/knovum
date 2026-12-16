import type * as PdfJsModule from "pdfjs-dist/legacy/build/pdf.mjs";
import type * as PdfViewerModule from "pdfjs-dist/legacy/web/pdf_viewer.mjs";

import type { PdfNormalizedRect } from "../../../model/reading/pdf-rect-geometry";
import type { ReaderViewState } from "../../../model/reading/reader-navigation-snapshot";
import type { PdfBookmark } from "./pdf-outline";
import type { RenderedPdfCrop } from "./pdf-region-render";

export type PdfAnnotationTool = "none" | "highlight" | "comment" | "area" | "ink";
export type PdfSpreadMode = 0 | 1 | 2;
export type PdfReaderViewState = Extract<ReaderViewState, { kind: "pdf" }>;

export interface PdfSearchMatches {
  current: number;
  total: number;
}

export interface PdfReaderOpening {
  container: HTMLDivElement;
  viewer: HTMLDivElement;
  url: string;
  page: number;
  passage: string | undefined;
  active?: boolean | undefined;
  initialViewState?: PdfReaderViewState | undefined;
  onPageChange: (page: number, pageCount: number) => void;
  onPageRendered?: (page: number) => void;
  onAnnotationLayerRendered?: (page: number) => void;
  onScaleChange?: (percent: number) => void;
  onOutline?: (bookmarks: readonly PdfBookmark[]) => void;
  onMatches?: (matches: PdfSearchMatches) => void;
}

export interface PdfReaderSession {
  setActive(active: boolean): void;
  goToPage(page: number): void;
  navigate(page: number, passage?: string | undefined): void;
  zoom(direction: 1 | -1): void;
  resetFit(): void;
  fitWidth(): void;
  fitPage(): void;
  setSpreadMode(mode: PdfSpreadMode): void;
  rotate(deltaDegrees: 90 | -90): void;
  captureViewState(): PdfReaderViewState;
  restoreViewState(viewState: PdfReaderViewState): void;
  find(query: string, direction?: "next" | "prev"): void;
  clearFind(): void;
  renderThumbnail(
    pageNumber: number,
    canvas: HTMLCanvasElement,
    targetWidth: number,
    signal?: AbortSignal,
  ): Promise<boolean>;
  renderRegionPng(pageNumber: number, rect: PdfNormalizedRect): Promise<RenderedPdfCrop>;
  close(): Promise<void>;
}

export const PDF_RESOURCES = "/pdfjs";

type LoadedPdfJs = {
  pdfjs: typeof PdfJsModule;
  viewer: typeof PdfViewerModule;
};

let pdfJsPromise: Promise<LoadedPdfJs> | undefined;
let sharedWorker: InstanceType<LoadedPdfJs["pdfjs"]["PDFWorker"]> | undefined;

export function loadPdfJs(): Promise<LoadedPdfJs> {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      Object.assign(globalThis, { pdfjsLib: pdfjs });
      pdfjs.GlobalWorkerOptions.workerSrc = `${PDF_RESOURCES}/pdf.worker.min.mjs`;
      const viewer = await import("pdfjs-dist/legacy/web/pdf_viewer.mjs");
      await import("pdfjs-dist/legacy/web/pdf_viewer.css");
      return { pdfjs, viewer };
    })().catch((error: unknown) => {
      pdfJsPromise = undefined;
      throw error;
    });
  }
  return pdfJsPromise;
}

/**
 * Returns one long-lived shared `PDFWorker` across all opened PDFs so opening or switching
 * documents never pays worker thread creation/teardown overhead.
 */
export function getSharedPdfWorker(
  pdfjs: LoadedPdfJs["pdfjs"],
): InstanceType<LoadedPdfJs["pdfjs"]["PDFWorker"]> {
  if (!sharedWorker || sharedWorker.destroyed) {
    sharedWorker = new pdfjs.PDFWorker();
  }
  return sharedWorker;
}

export function dispatchPdfFind(
  eventBus: { dispatch(name: string, data: object): void },
  query: string,
  options: { type?: "" | "again"; findPrevious?: boolean; highlightAll?: boolean } = {},
) {
  eventBus.dispatch("find", {
    source: null,
    type: options.type ?? "",
    query,
    caseSensitive: false,
    entireWord: false,
    highlightAll: options.highlightAll ?? false,
    findPrevious: options.findPrevious ?? false,
    matchDiacritics: false,
  });
}
