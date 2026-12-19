import { clamp } from "es-toolkit";

export interface DiagramSize {
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface MermaidViewerLabels {
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly preview: string;
  readonly close: string;
}

export interface MermaidPanZoomState {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export const MERMAID_MIN_INLINE_SCALE = 0.78;
const MERMAID_MIN_ZOOM = 0.25;
const MERMAID_MAX_ZOOM = 4;
export const MERMAID_ZOOM_STEP = 0.25;

export const DEFAULT_MERMAID_LABELS: MermaidViewerLabels = {
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  preview: "View fullscreen",
  close: "Close",
};

/** The diagram size assumed when a rendered SVG reports neither a viewBox nor explicit dimensions. */
export const UNREPORTED_DIAGRAM_SIZE: DiagramSize = { widthPx: 640, heightPx: 320 };

function parsePositiveNumber(raw: string | null): number | null {
  if (!raw || raw.includes("%")) return null;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Extracts the intrinsic coordinate dimensions of a rendered Mermaid SVG element. */
export function parseSvgDimensions(svg: Element): DiagramSize {
  const viewBox = svg.getAttribute("viewBox");
  if (viewBox) {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/u)
      .map(Number);
    const widthPx = parts[2];
    const heightPx = parts[3];
    if (
      widthPx &&
      heightPx &&
      Number.isFinite(widthPx) &&
      Number.isFinite(heightPx) &&
      widthPx > 0 &&
      heightPx > 0
    ) {
      return { widthPx, heightPx };
    }
  }
  const widthPx = parsePositiveNumber(svg.getAttribute("width"));
  const heightPx = parsePositiveNumber(svg.getAttribute("height"));
  if (widthPx && heightPx) return { widthPx, heightPx };
  return UNREPORTED_DIAGRAM_SIZE;
}

export function clampMermaidZoom(scale: number): number {
  const bounded = clamp(scale, MERMAID_MIN_ZOOM, MERMAID_MAX_ZOOM);
  return Math.round(bounded * 100) / 100;
}

/**
 * Computes the readable inline display scale for a Mermaid diagram:
 * narrow diagrams stay at 100%, moderately wide diagrams fit cleanly,
 * and dense wide diagrams never shrink below `MERMAID_MIN_INLINE_SCALE`.
 */
export function computeInlineMermaidScale(diagram: DiagramSize, viewportWidthPx: number): number {
  if (diagram.widthPx <= 0 || viewportWidthPx <= 0) return 1;
  if (diagram.widthPx <= viewportWidthPx) return 1;
  return Math.max(MERMAID_MIN_INLINE_SCALE, clampMermaidZoom(viewportWidthPx / diagram.widthPx));
}

/** Computes the initial fullscreen lightbox scale that frames the whole diagram cleanly. */
export function computeLightboxFitScale(diagram: DiagramSize, viewport: DiagramSize): number {
  if (diagram.widthPx <= 0 || diagram.heightPx <= 0) return 1;
  const usableWidthPx = Math.max(160, viewport.widthPx - 112);
  const usableHeightPx = Math.max(160, viewport.heightPx - 144);
  return clampMermaidZoom(Math.min(usableWidthPx / diagram.widthPx, usableHeightPx / diagram.heightPx, 1.5));
}

/** Adjusts pan offset when zooming so the point under the cursor stays visually anchored. */
export function zoomAroundAnchor(
  current: MermaidPanZoomState,
  nextScale: number,
  anchorOffset: { readonly x: number; readonly y: number },
): MermaidPanZoomState {
  const scale = clampMermaidZoom(nextScale);
  if (scale === current.scale || current.scale <= 0) return current;
  const ratio = scale / current.scale;
  return {
    scale,
    x: anchorOffset.x - (anchorOffset.x - current.x) * ratio,
    y: anchorOffset.y - (anchorOffset.y - current.y) * ratio,
  };
}
