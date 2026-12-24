export type RichArticleThemeId = "editorial-minimal" | "tech-indigo" | "warm-paper" | "graphite-mono";

export interface RichArticleTheme {
  readonly id: RichArticleThemeId;
  readonly wrapperStyle: string;
  readonly h1Style: string;
  readonly h2Style: string;
  readonly h3Style: string;
  readonly pStyle: string;
  readonly blockquoteStyle: string;
  readonly codeInlineStyle: string;
  readonly codeBlockStyle: string;
  readonly listStyle: string;
  readonly liStyle: string;
  readonly hrStyle: string;
  readonly linkStyle: string;
  readonly tableStyle: string;
  readonly thStyle: string;
  readonly tdStyle: string;
  readonly footerStyle: string;
}

const FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Helvetica Neue', 'Segoe UI', sans-serif";
const FONT_SERIF = "'Songti SC', 'Noto Serif SC', Georgia, Cambria, 'Times New Roman', serif";
const FONT_MONO = "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace";

function buildTheme(
  id: RichArticleThemeId,
  palette: {
    font: string;
    bg: string;
    ink: string;
    muted: string;
    accent: string;
    accentSoft: string;
    border: string;
    codeBg: string;
    codeInk: string;
  },
): RichArticleTheme {
  return {
    id,
    wrapperStyle: `font-family:${palette.font};font-size:15px;line-height:1.8;color:${palette.ink};background:${palette.bg};padding:4px 2px;word-break:break-word;`,
    h1Style: `font-size:22px;font-weight:700;line-height:1.35;margin:24px 0 14px;color:${palette.ink};letter-spacing:-0.01em;`,
    h2Style: `font-size:18px;font-weight:700;line-height:1.4;margin:26px 0 12px;padding-left:10px;border-left:3px solid ${palette.accent};color:${palette.ink};`,
    h3Style: `font-size:16px;font-weight:600;line-height:1.45;margin:20px 0 8px;color:${palette.ink};`,
    pStyle: `margin:0 0 14px;color:${palette.ink};`,
    blockquoteStyle: `margin:16px 0;padding:12px 16px;border-left:3px solid ${palette.accent};background:${palette.accentSoft};color:${palette.muted};border-radius:0 6px 6px 0;`,
    codeInlineStyle: `font-family:${FONT_MONO};font-size:13px;padding:2px 6px;border-radius:4px;background:${palette.accentSoft};color:${palette.accent};`,
    codeBlockStyle: `font-family:${FONT_MONO};font-size:12.5px;line-height:1.6;padding:14px 16px;border-radius:8px;background:${palette.codeBg};color:${palette.codeInk};overflow-x:auto;margin:16px 0;`,
    listStyle: `margin:0 0 14px;padding-left:22px;color:${palette.ink};`,
    liStyle: `margin:4px 0;`,
    hrStyle: `border:none;border-top:1px solid ${palette.border};margin:24px 0;`,
    linkStyle: `color:${palette.accent};text-decoration:underline;text-underline-offset:2px;`,
    tableStyle: `width:100%;border-collapse:collapse;margin:16px 0;font-size:13.5px;`,
    thStyle: `text-align:left;padding:8px 10px;border:1px solid ${palette.border};background:${palette.accentSoft};font-weight:600;`,
    tdStyle: `padding:8px 10px;border:1px solid ${palette.border};`,
    footerStyle: `margin-top:28px;padding-top:14px;border-top:1px solid ${palette.border};font-size:12.5px;color:${palette.muted};`,
  };
}

export const RICH_ARTICLE_THEMES: readonly RichArticleTheme[] = [
  buildTheme("editorial-minimal", {
    font: FONT_SANS,
    bg: "#FFFFFF",
    ink: "#242529",
    muted: "#5B5D66",
    accent: "#2563EB",
    accentSoft: "#F3F6FD",
    border: "#E5E7EB",
    codeBg: "#1E2028",
    codeInk: "#F3F4F6",
  }),
  buildTheme("tech-indigo", {
    font: FONT_SANS,
    bg: "#FFFFFF",
    ink: "#1E293B",
    muted: "#475569",
    accent: "#4F46E5",
    accentSoft: "#EEF2FF",
    border: "#CBD5E1",
    codeBg: "#0F172A",
    codeInk: "#E2E8F0",
  }),
  buildTheme("warm-paper", {
    font: FONT_SERIF,
    bg: "#FFFDF9",
    ink: "#2D2620",
    muted: "#6B5E52",
    accent: "#B45309",
    accentSoft: "#FEF6E7",
    border: "#E8DFD3",
    codeBg: "#2B2520",
    codeInk: "#F5EFE6",
  }),
  buildTheme("graphite-mono", {
    font: FONT_SANS,
    bg: "#FFFFFF",
    ink: "#18181B",
    muted: "#52525B",
    accent: "#18181B",
    accentSoft: "#F4F4F5",
    border: "#E4E4E7",
    codeBg: "#18181B",
    codeInk: "#FAFAFA",
  }),
];

export function getRichArticleTheme(themeId?: string | null): RichArticleTheme {
  return RICH_ARTICLE_THEMES.find((theme) => theme.id === themeId) ?? RICH_ARTICLE_THEMES[0]!;
}
