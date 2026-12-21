import type { Layout, Theme } from "@markmap/core";
import {
  createCardsTheme,
  createClassicTheme,
  minimalTheme,
  treeLayout,
  twoSidedLayout,
} from "@markmap/render";

export type KnovumMarkmapLayoutId = "two-sided" | "tree";
export type KnovumMarkmapThemeId = "minimal" | "cards" | "classic";

export interface KnovumMarkmapLayoutMetrics {
  readonly wrapWidth: number;
  readonly levelGap: number;
  readonly siblingGap: number;
}

export const DEFAULT_MARKMAP_LAYOUT_ID: KnovumMarkmapLayoutId = "two-sided";
export const DEFAULT_MARKMAP_THEME_ID: KnovumMarkmapThemeId = "minimal";

const MARKMAP_LAYOUT_IDS: readonly KnovumMarkmapLayoutId[] = ["two-sided", "tree"];
export const MARKMAP_THEME_IDS: readonly KnovumMarkmapThemeId[] = ["minimal", "cards", "classic"];

/** Knovum's 6 curated content hues aligned with DESIGN.md & src/styles/tokens.css. */
const KNOVUM_BRANCH_COLORS = ["#2563EB", "#0D9488", "#D97706", "#9333EA", "#DB2777", "#15803D"];
const KNOVUM_CARD_NEUTRAL_COLORS = ["#B9BCC6"];

const KNOVUM_FONT_FAMILY =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", "PingFang SC", sans-serif';
const KNOVUM_MONO_FAMILY = 'ui-monospace, "SFMono-Regular", "Cascadia Mono", Consolas, monospace';

const KNOVUM_LIGHT_TOKENS: Record<string, string> = {
  "mm-text": "#242529",
  "mm-bg": "#FCFCFD",
  "mm-card-bg": "#FFFFFF",
  "mm-toggle-bg": "#FFFFFF",
  "mm-link": "#2563EB",
  "mm-code-bg": "#F3F3F5",
  "mm-code-text": "#3F4148",
  "mm-mark-bg": "#FEF08A",
  "mm-checkbox": "#5B5D66",
  "mm-note-dot": "#6B6D76",
  "mm-edge": "#C8CAD0",
};

const KNOVUM_DARK_TOKENS: Record<string, string> = {
  "mm-text": "#F2F3F5",
  "mm-bg": "#18191C",
  "mm-card-bg": "#23252A",
  "mm-toggle-bg": "#23252A",
  "mm-link": "#60A5FA",
  "mm-code-bg": "#2B2D33",
  "mm-code-text": "#D4D6DC",
  "mm-mark-bg": "#6B5A1E",
  "mm-checkbox": "#A1A4AE",
  "mm-note-dot": "#8E929E",
  "mm-edge": "#4A4D57",
};

const NODE_PADDING_BY_THEME: Record<KnovumMarkmapThemeId, readonly [number, number, number, number]> = {
  minimal: [4, 8, 4, 8],
  cards: [8, 14, 8, 14],
  classic: [4, 10, 6, 10],
};

const NODE_MIN_HEIGHT_BY_THEME: Record<KnovumMarkmapThemeId, number> = {
  minimal: 26,
  cards: 36,
  classic: 28,
};

function applyKnovumDesignTokens(
  themeId: KnovumMarkmapThemeId,
  base: Theme,
  darkOverrides: Record<string, string> = {},
): Theme {
  return {
    ...base,
    // Markmap's Font.lineHeight is measured in pixels (not a CSS unitless ratio).
    font: { ...base.font, family: KNOVUM_FONT_FAMILY, size: 14, lineHeight: 21 },
    codeFontFamily: KNOVUM_MONO_FAMILY,
    tokens: { ...base.tokens, ...KNOVUM_LIGHT_TOKENS },
    darkTokens: { ...base.darkTokens, ...KNOVUM_DARK_TOKENS, ...darkOverrides },
    node: {
      ...base.node,
      padding: [...NODE_PADDING_BY_THEME[themeId]],
      minHeight: NODE_MIN_HEIGHT_BY_THEME[themeId],
    },
  };
}

const KNOVUM_THEMES: Record<KnovumMarkmapThemeId, Theme> = {
  minimal: applyKnovumDesignTokens("minimal", minimalTheme),
  // Neutral hairline card borders matching Knovum's canvas cards in both light & dark modes.
  cards: applyKnovumDesignTokens(
    "cards",
    createCardsTheme({ color: KNOVUM_CARD_NEUTRAL_COLORS, colorDepth: 1 }),
    { "mm-branch-0": "#4A4D57" },
  ),
  classic: applyKnovumDesignTokens(
    "classic",
    createClassicTheme({ color: KNOVUM_BRANCH_COLORS, colorDepth: 2 }),
  ),
};

const KNOVUM_LAYOUTS: Record<KnovumMarkmapLayoutId, Layout> = {
  "two-sided": twoSidedLayout,
  tree: treeLayout,
};

const KNOVUM_LAYOUT_METRICS: Record<KnovumMarkmapLayoutId, KnovumMarkmapLayoutMetrics> = {
  "two-sided": { wrapWidth: 260, levelGap: 72, siblingGap: 16 },
  tree: { wrapWidth: 260, levelGap: 72, siblingGap: 16 },
};

export function isKnovumMarkmapLayoutId(value: unknown): value is KnovumMarkmapLayoutId {
  return typeof value === "string" && (MARKMAP_LAYOUT_IDS as readonly string[]).includes(value);
}

export function isKnovumMarkmapThemeId(value: unknown): value is KnovumMarkmapThemeId {
  return typeof value === "string" && (MARKMAP_THEME_IDS as readonly string[]).includes(value);
}

export function resolveKnovumMarkmapTheme(themeId: KnovumMarkmapThemeId): Theme {
  return KNOVUM_THEMES[themeId];
}

export function resolveKnovumMarkmapLayout(layoutId: KnovumMarkmapLayoutId): Layout {
  return KNOVUM_LAYOUTS[layoutId];
}

export function resolveKnovumMarkmapLayoutMetrics(
  layoutId: KnovumMarkmapLayoutId,
): KnovumMarkmapLayoutMetrics {
  return KNOVUM_LAYOUT_METRICS[layoutId];
}
