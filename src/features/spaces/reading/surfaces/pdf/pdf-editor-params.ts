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
  initialViewState?: PdfReaderViewState | undefined;
  onPageChange: (page: number, pageCount: number) => void;
  onPageRendered?: (page: number) => void;
  onAnnotationLayerRendered?: (page: number) => void;
  onScaleChange?: (percent: number) => void;
  onOutline?: (bookmarks: readonly PdfBookmark[]) => void;
  onMatches?: (matches: PdfSearchMatches) => void;
}

export interface PdfReaderSession {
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
  renderThumbnail(pageNumber: number, canvas: HTMLCanvasElement, targetWidth: number): Promise<void>;
  renderRegionPng(pageNumber: number, rect: PdfNormalizedRect): Promise<RenderedPdfCrop>;
  close(): Promise<void>;
}

export const PDF_RESOURCES = "/pdfjs";

export async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  Object.assign(globalThis, { pdfjsLib: pdfjs });
  pdfjs.GlobalWorkerOptions.workerSrc = `${PDF_RESOURCES}/pdf.worker.min.mjs`;
  const viewer = await import("pdfjs-dist/legacy/web/pdf_viewer.mjs");
  await import("pdfjs-dist/legacy/web/pdf_viewer.css");
  return { pdfjs, viewer };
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
