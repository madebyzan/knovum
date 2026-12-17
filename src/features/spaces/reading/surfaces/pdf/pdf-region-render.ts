import { clamp } from "es-toolkit";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";

import type { PdfNormalizedRect } from "../../../model/reading/pdf-rect-geometry";

export interface RenderedPdfCrop {
  bytes: Uint8Array;
  width: number;
  height: number;
}

export interface PdfRegionRenderPlanInput {
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly rect: PdfNormalizedRect;
  readonly devicePixelRatio?: number | undefined;
  readonly viewerScale?: number | undefined;
}

export interface PdfRegionRenderPlan {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
  readonly height: number;
}

interface PdfThumbnailRenderTarget {
  readonly pageNumber: number;
  readonly canvas: HTMLCanvasElement;
  readonly targetWidth: number;
}

/** PDF.js base coordinates are in 72pt units while CSS pixels are 96 DPI. */
const PDF_TO_CSS_SCALE = 96 / 72;
const MIN_CAPTURE_SCALE = 4.0;
const MAX_CAPTURE_SCALE = 6.0;
const TARGET_SMALL_CROP_LONG_EDGE_PX = 1800;
const MAX_CAPTURE_EDGE_PX = 4096;
const MAX_CAPTURE_PIXELS = 12_000_000;

/**
 * Computes an adaptive HiDPI PDF.js render scale and translated pixel crop box.
 * Small dense regions (equations, tables, diagrams) automatically boost up to 6x (~432 DPI),
 * while large selections stay bounded inside safe WebView canvas memory limits.
 */
export function resolvePdfRegionRenderPlan(input: PdfRegionRenderPlanInput): PdfRegionRenderPlan {
  const pageWidth = Math.max(1, input.pageWidth);
  const pageHeight = Math.max(1, input.pageHeight);
  const rx = clamp(input.rect.x, 0, 1);
  const ry = clamp(input.rect.y, 0, 1);
  const rw = clamp(input.rect.width, 0, 1 - rx);
  const rh = clamp(input.rect.height, 0, 1 - ry);

  const cropPdfWidth = Math.max(1, rw * pageWidth);
  const cropPdfHeight = Math.max(1, rh * pageHeight);
  const dpr = clamp(input.devicePixelRatio ?? 1, 1, 3);
  const viewerScale = clamp(input.viewerScale ?? 1, 0.5, 4);

  const baselineScale = Math.max(MIN_CAPTURE_SCALE, viewerScale * PDF_TO_CSS_SCALE * Math.max(dpr, 2));
  const smallCropBoost = TARGET_SMALL_CROP_LONG_EDGE_PX / Math.max(cropPdfWidth, cropPdfHeight);
  const desiredScale = clamp(Math.max(baselineScale, smallCropBoost), MIN_CAPTURE_SCALE, MAX_CAPTURE_SCALE);

  const maxEdgeScale = Math.min(MAX_CAPTURE_EDGE_PX / cropPdfWidth, MAX_CAPTURE_EDGE_PX / cropPdfHeight);
  const maxAreaScale = Math.sqrt(MAX_CAPTURE_PIXELS / (cropPdfWidth * cropPdfHeight));
  const scale = Math.max(0.1, Math.min(desiredScale, maxEdgeScale, maxAreaScale));

  const fullWidth = Math.max(1, Math.round(pageWidth * scale));
  const fullHeight = Math.max(1, Math.round(pageHeight * scale));
  const offsetX = clamp(Math.floor(rx * fullWidth), 0, Math.max(0, fullWidth - 2));
  const offsetY = clamp(Math.floor(ry * fullHeight), 0, Math.max(0, fullHeight - 2));
  const width = Math.max(2, Math.min(fullWidth - offsetX, Math.ceil(rw * fullWidth)));
  const height = Math.max(2, Math.min(fullHeight - offsetY, Math.ceil(rh * fullHeight)));

  return { scale, offsetX, offsetY, width, height };
}

function isRenderCancelled(error: unknown, signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted || (error instanceof Error && error.name === "RenderingCancelledException"));
}

/**
 * Renders a single PDF page thumbnail onto a target canvas at crisp device pixel density.
 * Supports AbortSignal cancellation so hiding the reader or switching tabs immediately cancels
 * in-flight pdf.js RenderTasks instead of contending with the active tab.
 */
async function runCancellableRender(
  renderTask: { promise: Promise<void>; cancel(): void },
  signal?: AbortSignal,
): Promise<boolean> {
  const onAbort = () => renderTask.cancel();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    await renderTask.promise;
    return !signal?.aborted;
  } catch (error) {
    if (isRenderCancelled(error, signal)) return false;
    throw error;
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

export async function renderPdfPageThumbnail(
  doc: PDFDocumentProxy,
  target: PdfThumbnailRenderTarget,
  signal?: AbortSignal,
): Promise<boolean> {
  if (signal?.aborted) return false;
  const page = await doc.getPage(target.pageNumber);
  if (signal?.aborted) return false;
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({ scale: (target.targetWidth / base.width) * dpr });
  target.canvas.width = Math.max(1, Math.round(viewport.width));
  target.canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = target.canvas.getContext("2d");
  if (!ctx || signal?.aborted) return false;
  return runCancellableRender(page.render({ canvasContext: ctx, viewport, canvas: target.canvas }), signal);
}

export interface RenderPdfRegionOptions {
  readonly rotation?: number | undefined;
  readonly viewerScale?: number | undefined;
}

/**
 * Renders a crisp HiDPI cropped PNG for a normalized [0..1] rectangle on a PDF page.
 * Renders directly into the crop-sized canvas via a PDF.js translation transform rather than
 * allocating an oversized full-page canvas.
 */
export async function renderPdfRegionPng(
  doc: PDFDocumentProxy,
  pageNumber: number,
  rect: PdfNormalizedRect,
  options: RenderPdfRegionOptions = {},
): Promise<RenderedPdfCrop> {
  const rotation = options.rotation ?? 0;
  const viewerScale = options.viewerScale ?? 1;
  const page = await doc.getPage(pageNumber);
  const effectiveRotation = (page.rotate + rotation) % 360;
  const baseViewport = page.getViewport({ scale: 1, rotation: effectiveRotation });
  const plan = resolvePdfRegionRenderPlan({
    pageWidth: baseViewport.width,
    pageHeight: baseViewport.height,
    rect,
    devicePixelRatio: globalThis.devicePixelRatio,
    viewerScale,
  });

  const viewport = page.getViewport({ scale: plan.scale, rotation: effectiveRotation });
  const cropCanvas = document.createElement("canvas");
  cropCanvas.width = plan.width;
  cropCanvas.height = plan.height;
  try {
    const cropCtx = cropCanvas.getContext("2d");
    if (!cropCtx) throw new Error("Crop canvas 2D context is unavailable");

    // Fill white paper backing before vector painting so transparent PDF backgrounds stay crisp.
    cropCtx.fillStyle = "#ffffff";
    cropCtx.fillRect(0, 0, plan.width, plan.height);

    await page.render({
      canvasContext: cropCtx,
      viewport,
      transform: [1, 0, 0, 1, -plan.offsetX, -plan.offsetY],
      canvas: cropCanvas,
    }).promise;

    const blob = await new Promise<Blob | null>((resolve) => cropCanvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Failed to encode PDF region as PNG");
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: plan.width, height: plan.height };
  } finally {
    // Immediately release the offscreen WebView GPU backing store after PNG encoding.
    cropCanvas.width = 0;
    cropCanvas.height = 0;
  }
}
