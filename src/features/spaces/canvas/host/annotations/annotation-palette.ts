export const ANNOTATION_HIGHLIGHT_SWATCHES = ["#FEF08A", "#BBF7D0", "#BFDBFE", "#FBCFE8", "#FED7AA"] as const;

export const ANNOTATION_INK_SWATCHES = ["#1F2328", "#DC2626", "#2563EB", "#15803D"] as const;
export const ANNOTATION_INK_WIDTHS = [2, 4, 7] as const;

export const DEFAULT_HIGHLIGHT_COLOR = ANNOTATION_HIGHLIGHT_SWATCHES[0];
export const DEFAULT_COMMENT_COLOR = ANNOTATION_HIGHLIGHT_SWATCHES[2];
export const DEFAULT_AREA_COLOR = ANNOTATION_INK_SWATCHES[2];
export const DEFAULT_INK_COLOR = ANNOTATION_INK_SWATCHES[1];

/** Converts a #rrggbb swatch into an rgba() CSS string for translucent reader overlays. */
export function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.trim();
  if (!/^#[0-9a-fA-F]{6}$/u.test(normalized)) return `rgb(250 204 21 / ${alpha})`;
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}
