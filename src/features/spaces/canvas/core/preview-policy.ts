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
 * Resolves the mounted DOM node detail tier from display zoom and canvas density.
 *
 * Below 50% display zoom cards render on the Konva overview layer; once mounted at >= 50%,
 * detail increases monotonically across `compact` -> `standard` -> `full` without ever dropping
 * primary visual identity (like hero images) that was already visible in overview mode.
 */
export function canvasPreviewPolicy(zoomPercent: number, nodeCount: number): CanvasPreviewPolicy {
  const full = richPreviewZoomThreshold(nodeCount);
  const standard = Math.max(65, full - 20);
  if (zoomPercent >= full) return PREVIEW_POLICY_BY_LEVEL.full;
  if (zoomPercent >= standard) return PREVIEW_POLICY_BY_LEVEL.standard;
  return PREVIEW_POLICY_BY_LEVEL.compact;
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
