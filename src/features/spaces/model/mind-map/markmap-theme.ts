import type { Layout, Theme } from "@markmap/core";
import {
  createCardsTheme,
  createClassicTheme,
  minimalTheme,
  orgChartLayout,
  treeLayout,
  twoSidedLayout,
} from "@markmap/render";

export type KnovumMarkmapLayoutId = "two-sided" | "tree" | "org-chart";
export type KnovumMarkmapThemeId = "classic" | "cards" | "minimal";

/** Knovum's 6 curated content hues aligned with DESIGN.md & src/styles/tokens.css. */
const KNOVUM_BRANCH_COLORS = ["#2563EB", "#0D9488", "#D97706", "#9333EA", "#DB2777", "#15803D"];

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

export interface KnovumMarkmapLayoutMetrics {
  readonly wrapWidth: number;
  readonly levelGap: number;
  readonly siblingGap: number;
}

const NODE_PADDING_BY_THEME: Record<KnovumMarkmapThemeId, readonly [number, number, number, number]> = {
  classic: [4, 10, 6, 10],
  cards: [8, 14, 8, 14],
  minimal: [4, 8, 4, 8],
};

const NODE_MIN_HEIGHT_BY_THEME: Record<KnovumMarkmapThemeId, number> = {
  classic: 28,
  cards: 36,
  minimal: 26,
};

function applyKnovumDesignTokens(themeId: KnovumMarkmapThemeId, base: Theme): Theme {
  return {
    ...base,
    // Markmap's Font.lineHeight is measured in pixels (not a CSS unitless ratio).
    font: { ...base.font, family: KNOVUM_FONT_FAMILY, size: 14, lineHeight: 21 },
    codeFontFamily: KNOVUM_MONO_FAMILY,
    tokens: { ...base.tokens, ...KNOVUM_LIGHT_TOKENS },
    darkTokens: { ...base.darkTokens, ...KNOVUM_DARK_TOKENS },
    node: {
      ...base.node,
      padding: [...NODE_PADDING_BY_THEME[themeId]],
      minHeight: NODE_MIN_HEIGHT_BY_THEME[themeId],
    },
  };
}

const KNOVUM_THEMES: Record<KnovumMarkmapThemeId, Theme> = {
  classic: applyKnovumDesignTokens(
    "classic",
    createClassicTheme({ color: KNOVUM_BRANCH_COLORS, colorDepth: 2 }),
  ),
  cards: applyKnovumDesignTokens("cards", createCardsTheme({ color: KNOVUM_BRANCH_COLORS, colorDepth: 2 })),
  minimal: applyKnovumDesignTokens("minimal", minimalTheme),
};

const KNOVUM_LAYOUTS: Record<KnovumMarkmapLayoutId, Layout> = {
  "two-sided": twoSidedLayout,
  tree: treeLayout,
  "org-chart": orgChartLayout,
};

const KNOVUM_LAYOUT_METRICS: Record<KnovumMarkmapLayoutId, KnovumMarkmapLayoutMetrics> = {
  "two-sided": { wrapWidth: 260, levelGap: 72, siblingGap: 16 },
  tree: { wrapWidth: 260, levelGap: 72, siblingGap: 16 },
  "org-chart": { wrapWidth: 210, levelGap: 60, siblingGap: 10 },
};

export const MARKMAP_LAYOUT_ORDER: readonly KnovumMarkmapLayoutId[] = ["two-sided", "tree", "org-chart"];
export const MARKMAP_THEME_ORDER: readonly KnovumMarkmapThemeId[] = ["classic", "cards", "minimal"];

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
