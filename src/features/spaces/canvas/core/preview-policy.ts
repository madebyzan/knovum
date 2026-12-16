export const CANVAS_PREVIEW_CHARACTERS_PER_ITEM = 1024;

type CanvasPreviewLevel = "compact" | "standard" | "full";

export interface CanvasPreviewPolicy {
  level: CanvasPreviewLevel;
  /** Rich-text / Markdown / list-item preview block budget. */
  previewItemLimit: 3 | 6 | 12;
  /** Line budget for code preview cards so they stay legible across mounted zoom tiers. */
  codeLineLimit: 8 | 16 | 32;
}

export interface CanvasNodePresentationContext {
  viewport: CanvasPreviewPolicy;
  mode: "interactive" | "preview";
}

export const PREVIEW_POLICY_BY_LEVEL: Readonly<Record<CanvasPreviewLevel, CanvasPreviewPolicy>> = {
  compact: { level: "compact", previewItemLimit: 3, codeLineLimit: 8 },
  standard: { level: "standard", previewItemLimit: 6, codeLineLimit: 16 },
  full: { level: "full", previewItemLimit: 12, codeLineLimit: 32 },
};

/**
 * Single zoom-invariant preview policy for mounted DOM cards (`>= 50%` display zoom).
 *
 * Below 50% display zoom cards render on the Konva overview layer (`showsNodeContent`). Once
 * mounted as DOM, keeping the preview budget constant eliminates content-count mutations,
 * subtitle/font-size jumps, and main-thread Markdown/Tiptap re-parses when zooming across
 * intermediate zoom thresholds.
 */
export function canvasPreviewPolicy(_zoomPercent: number, _nodeCount: number): CanvasPreviewPolicy {
  return PREVIEW_POLICY_BY_LEVEL.full;
}

export function canvasNodePresentationContext(
  viewport: CanvasPreviewPolicy,
  interactive: boolean,
): CanvasNodePresentationContext {
  return { viewport, mode: interactive ? "interactive" : "preview" };
}

export function richPreviewZoomThreshold(nodeCount: number) {
  if (nodeCount >= 1_500) return 115;
  if (nodeCount >= 800) return 102;
  if (nodeCount >= 400) return 92;
  return 85;
}
