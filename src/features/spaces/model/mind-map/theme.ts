import type { Layout, Theme } from "@markmap/core";
import {
  createCardsTheme,
  createClassicTheme,
  minimalTheme,
  treeLayout,
  twoSidedLayout,
} from "@markmap/render";

export type MindMapViewMode = "document" | "mind-map";
export type MindMapLayoutId = "two-sided" | "tree";
export type MindMapThemeId = "minimal" | "cards" | "classic";

export const DEFAULT_MIND_MAP_LAYOUT_ID: MindMapLayoutId = "two-sided";
export const DEFAULT_MIND_MAP_THEME_ID: MindMapThemeId = "minimal";

const MIND_MAP_LAYOUT_IDS: readonly MindMapLayoutId[] = ["two-sided", "tree"];
export const MIND_MAP_THEME_IDS: readonly MindMapThemeId[] = ["minimal", "cards", "classic"];

export const MIND_MAP_LAYOUT_METRICS = {
  wrapWidth: 260,
  levelGap: 72,
  siblingGap: 16,
} as const;

/** Knovum's 6 curated content hues aligned with DESIGN.md & src/styles/tokens.css. */
const BRANCH_COLORS = ["#2563EB", "#0D9488", "#D97706", "#9333EA", "#DB2777", "#15803D"];
const CARD_NEUTRAL_COLORS = ["#B9BCC6"];

const FONT_FAMILY =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", "PingFang SC", sans-serif';
const MONO_FAMILY = 'ui-monospace, "SFMono-Regular", "Cascadia Mono", Consolas, monospace';

const LIGHT_TOKENS: Record<string, string> = {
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

const DARK_TOKENS: Record<string, string> = {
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

const NODE_PADDING_BY_THEME: Record<MindMapThemeId, readonly [number, number, number, number]> = {
  minimal: [4, 8, 4, 8],
  cards: [8, 14, 8, 14],
  classic: [4, 10, 6, 10],
};

const NODE_MIN_HEIGHT_BY_THEME: Record<MindMapThemeId, number> = {
  minimal: 26,
  cards: 36,
  classic: 28,
};

function applyDesignTokens(
  themeId: MindMapThemeId,
  base: Theme,
  darkOverrides: Record<string, string> = {},
): Theme {
  return {
    ...base,
    // Markmap's Font.lineHeight is measured in pixels (not a CSS unitless ratio).
    font: { ...base.font, family: FONT_FAMILY, size: 14, lineHeight: 21 },
    codeFontFamily: MONO_FAMILY,
    tokens: { ...base.tokens, ...LIGHT_TOKENS },
    darkTokens: { ...base.darkTokens, ...DARK_TOKENS, ...darkOverrides },
    node: {
      ...base.node,
      padding: [...NODE_PADDING_BY_THEME[themeId]],
      minHeight: NODE_MIN_HEIGHT_BY_THEME[themeId],
    },
  };
}

const THEMES: Record<MindMapThemeId, Theme> = {
  minimal: applyDesignTokens("minimal", minimalTheme),
  // Neutral hairline card borders matching Knovum's canvas cards in both light & dark modes.
  cards: applyDesignTokens("cards", createCardsTheme({ color: CARD_NEUTRAL_COLORS, colorDepth: 1 }), {
    "mm-branch-0": "#4A4D57",
  }),
  classic: applyDesignTokens("classic", createClassicTheme({ color: BRANCH_COLORS, colorDepth: 2 })),
};

const LAYOUTS: Record<MindMapLayoutId, Layout> = {
  "two-sided": twoSidedLayout,
  tree: treeLayout,
};

export function isMindMapLayoutId(value: unknown): value is MindMapLayoutId {
  return typeof value === "string" && (MIND_MAP_LAYOUT_IDS as readonly string[]).includes(value);
}

export function isMindMapThemeId(value: unknown): value is MindMapThemeId {
  return typeof value === "string" && (MIND_MAP_THEME_IDS as readonly string[]).includes(value);
}

export function resolveMindMapTheme(themeId: MindMapThemeId): Theme {
  return THEMES[themeId];
}

export function resolveMindMapLayout(layoutId: MindMapLayoutId): Layout {
  return LAYOUTS[layoutId];
}
