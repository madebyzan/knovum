export type RichArticleThemeId = "knovum-editorial";

export const DEFAULT_RICH_ARTICLE_THEME_ID: RichArticleThemeId = "knovum-editorial";

export type CalloutKind = "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";

interface CalloutThemeStyle {
  readonly label: string;
  readonly containerStyle: string;
  readonly titleStyle: string;
}

export interface RichArticleTheme {
  readonly id: RichArticleThemeId;
  readonly wrapperStyle: string;
  readonly h1Style: string;
  readonly h2Style: string;
  readonly h3Style: string;
  readonly pStyle: string;
  readonly strongStyle: string;
  readonly emStyle: string;
  readonly markStyle: string;
  readonly blockquoteStyle: string;
  readonly blockquoteParagraphStyle: string;
  readonly blockquoteLastParagraphStyle: string;
  readonly codeInlineStyle: string;
  readonly codeWindowStyle: string;
  readonly codeLangStyle: string;
  readonly codePreStyle: string;
  readonly listWrapStyle: string;
  readonly listRowStyle: string;
  readonly listBodyStyle: string;
  readonly ulBulletStyle: string;
  readonly olNumStyle: string;
  readonly hrStyle: string;
  readonly linkTextStyle: string;
  readonly footnoteSupStyle: string;
  readonly imageWrapStyle: string;
  readonly imgStyle: string;
  readonly imageCaptionStyle: string;
  readonly tableWrapStyle: string;
  readonly tableStyle: string;
  readonly thStyle: string;
  readonly tdStyle: string;
  readonly footerStyle: string;
  readonly footerHeadingStyle: string;
  readonly footerItemStyle: string;
  readonly footerIndexStyle: string;
  readonly footerUrlStyle: string;
  readonly calloutBodyStyle: string;
  readonly calloutLastBodyStyle: string;
  readonly callouts: Record<CalloutKind, CalloutThemeStyle>;
}

const FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'MiSans', 'HarmonyOS Sans SC', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif";
const FONT_MONO =
  "'SF Mono', 'JetBrains Mono', ui-monospace, Menlo, Monaco, Consolas, 'Liberation Mono', monospace";

const INK_PRIMARY = "#111111";
const INK_BODY = "#262626";
const INK_SECONDARY = "#4A4A4F";
const INK_CALLOUT = "#3A3A3C";
const INK_MUTED = "#6E6E73";
const INK_CODE = "#1F2328";
const SURFACE_PAPER = "#F6F7F9";
const SURFACE_INLINE_CODE = "#F2F3F5";
const HAIRLINE = "#E6E8EC";
const HAIRLINE_STRONG = "#D1D5DB";
const ACCENT_LINK = "#0969DA";

function makeCallout(label: string, accent: string): CalloutThemeStyle {
  return {
    label,
    containerStyle: `margin:26px 0;padding:15px 18px;background-color:${SURFACE_PAPER};border:1px solid ${HAIRLINE};border-left:2px solid ${accent};border-radius:6px;font-size:15px;line-height:1.72;color:${INK_CALLOUT};text-align:left;box-sizing:border-box;`,
    titleStyle: `margin:0 0 6px;font-size:12.5px;font-weight:600;line-height:1.4;letter-spacing:0.04em;color:${accent};text-align:left;`,
  };
}

const KNOVUM_EDITORIAL_THEME: RichArticleTheme = {
  id: DEFAULT_RICH_ARTICLE_THEME_ID,
  wrapperStyle: `font-family:${FONT_SANS};font-size:16px;line-height:1.78;letter-spacing:0.02em;color:${INK_BODY};background-color:transparent;word-break:break-word;text-align:left;box-sizing:border-box;`,
  h1Style: `font-size:23px;font-weight:700;line-height:1.35;letter-spacing:-0.02em;color:${INK_PRIMARY};margin:32px 0 18px;padding-bottom:12px;border-bottom:1px solid ${HAIRLINE};text-align:left;`,
  h2Style: `font-size:20px;font-weight:600;line-height:1.42;letter-spacing:-0.02em;color:${INK_PRIMARY};margin:44px 0 16px;text-align:left;`,
  h3Style: `font-size:17px;font-weight:600;line-height:1.48;letter-spacing:-0.01em;color:${INK_PRIMARY};margin:30px 0 12px;text-align:left;`,
  pStyle: `margin:0 0 20px;font-size:16px;line-height:1.78;letter-spacing:0.02em;color:${INK_BODY};text-align:left;`,
  strongStyle: `font-weight:600;color:${INK_PRIMARY};`,
  emStyle: `font-style:normal;font-weight:500;color:${INK_SECONDARY};`,
  markStyle: `background-color:#F3EEDB;color:${INK_PRIMARY};padding:1px 4px;border-radius:3px;`,
  blockquoteStyle: `margin:26px 0;padding:2px 0 2px 16px;border-left:2px solid ${HAIRLINE_STRONG};color:${INK_SECONDARY};font-size:15.5px;line-height:1.75;letter-spacing:0.015em;background-color:transparent;text-align:left;`,
  blockquoteParagraphStyle: `margin:0 0 12px;font-size:15.5px;line-height:1.75;letter-spacing:0.015em;color:${INK_SECONDARY};text-align:left;`,
  blockquoteLastParagraphStyle: `margin:0;font-size:15.5px;line-height:1.75;letter-spacing:0.015em;color:${INK_SECONDARY};text-align:left;`,
  codeInlineStyle: `font-family:${FONT_MONO};font-size:13.5px;padding:1.5px 5px;margin:0 2px;border-radius:4px;background-color:${SURFACE_INLINE_CODE};color:${INK_CODE};border:1px solid ${HAIRLINE};letter-spacing:0;`,
  codeWindowStyle: `margin:26px 0;background-color:${SURFACE_PAPER};border:1px solid ${HAIRLINE};border-radius:8px;overflow:hidden;box-sizing:border-box;`,
  codeLangStyle: `margin:0;padding:8px 16px 0;color:${INK_MUTED};font-family:${FONT_MONO};font-size:11px;font-weight:500;line-height:1.2;letter-spacing:0.04em;text-transform:lowercase;text-align:left;`,
  codePreStyle: `margin:0;padding:14px 16px 16px;font-family:${FONT_MONO};font-size:13px;line-height:1.68;color:${INK_CODE};background-color:${SURFACE_PAPER};overflow-x:auto;-webkit-overflow-scrolling:touch;letter-spacing:0;white-space:pre;word-wrap:normal;word-break:normal;max-width:100%;box-sizing:border-box;text-align:left;`,
  listWrapStyle: `margin:0 0 20px;padding:0;text-align:left;`,
  listRowStyle: `display:flex;align-items:flex-start;margin:0 0 10px;`,
  listBodyStyle: `flex:1;min-width:0;font-size:16px;line-height:1.78;letter-spacing:0.02em;color:${INK_BODY};text-align:left;`,
  ulBulletStyle: `display:inline-block;width:5px;height:5px;margin:11px 12px 0 4px;border-radius:50%;background-color:#8E8E93;flex-shrink:0;`,
  olNumStyle: `display:inline-block;min-width:22px;margin:0 8px 0 0;color:${INK_MUTED};font-family:${FONT_MONO};font-size:14px;font-weight:500;line-height:1.78;text-align:right;flex-shrink:0;`,
  hrStyle: `margin:40px auto;width:48px;height:1px;background-color:${HAIRLINE_STRONG};font-size:0;line-height:0;`,
  linkTextStyle: `color:${INK_PRIMARY};border-bottom:1px solid #C7CBD1;padding-bottom:1px;text-decoration:none;`,
  footnoteSupStyle: `margin-left:2px;color:${ACCENT_LINK};font-family:${FONT_MONO};font-size:11px;font-weight:500;line-height:0;vertical-align:super;letter-spacing:0;`,
  imageWrapStyle: `margin:28px 0;text-align:center;`,
  imgStyle: `display:block;width:100%;max-width:100%;height:auto;margin:0 auto;border-radius:6px;`,
  imageCaptionStyle: `margin:10px 0 0;padding:0 8px;color:${INK_MUTED};font-size:13px;line-height:1.55;letter-spacing:0.01em;text-align:center;`,
  tableWrapStyle: `margin:26px 0;overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid ${HAIRLINE};border-radius:8px;`,
  tableStyle: `width:100%;min-width:100%;border-collapse:collapse;font-size:13.5px;line-height:1.6;text-align:left;letter-spacing:0.01em;`,
  thStyle: `padding:9px 12px;background-color:${SURFACE_PAPER};color:${INK_PRIMARY};font-weight:600;border-bottom:1px solid ${HAIRLINE};font-size:12.5px;text-align:left;white-space:nowrap;min-width:88px;`,
  tdStyle: `padding:9px 12px;color:${INK_BODY};border-bottom:1px solid ${HAIRLINE};background-color:transparent;text-align:left;min-width:104px;vertical-align:top;word-break:normal;`,
  footerStyle: `margin:44px 0 0;padding:20px 0 0;border-top:1px solid ${HAIRLINE};font-size:12.5px;line-height:1.68;color:${INK_MUTED};text-align:left;`,
  footerHeadingStyle: `margin:0 0 12px;font-size:13px;font-weight:600;color:${INK_PRIMARY};letter-spacing:0.02em;text-align:left;`,
  footerItemStyle: `margin:0 0 8px;font-size:12.5px;line-height:1.65;color:${INK_MUTED};word-break:break-all;text-align:left;`,
  footerIndexStyle: `font-family:${FONT_MONO};font-size:11.5px;font-weight:500;color:${ACCENT_LINK};margin-right:6px;`,
  footerUrlStyle: `display:block;color:${INK_MUTED};font-family:${FONT_MONO};font-size:11.5px;margin-top:2px;padding-left:24px;`,
  calloutBodyStyle: `margin:0 0 10px;font-size:15px;line-height:1.72;color:${INK_CALLOUT};text-align:left;`,
  calloutLastBodyStyle: `margin:0;font-size:15px;line-height:1.72;color:${INK_CALLOUT};text-align:left;`,
  callouts: {
    NOTE: makeCallout("说明", "#57606A"),
    TIP: makeCallout("建议", "#116329"),
    IMPORTANT: makeCallout("要点", ACCENT_LINK),
    WARNING: makeCallout("注意", "#9A6700"),
    CAUTION: makeCallout("风险", "#CF222E"),
  },
};

const RICH_ARTICLE_THEMES: Record<RichArticleThemeId, RichArticleTheme> = {
  "knovum-editorial": KNOVUM_EDITORIAL_THEME,
};

export type RichArticleCalloutLabels = Partial<Record<CalloutKind, string>>;

export function getRichArticleTheme(
  themeId?: string | null,
  calloutLabels?: RichArticleCalloutLabels,
): RichArticleTheme {
  const base =
    themeId && themeId in RICH_ARTICLE_THEMES
      ? RICH_ARTICLE_THEMES[themeId as RichArticleThemeId]
      : KNOVUM_EDITORIAL_THEME;
  if (!calloutLabels) return base;
  const callouts = { ...base.callouts };
  for (const kind of Object.keys(callouts) as CalloutKind[]) {
    const override = calloutLabels[kind]?.trim();
    if (override) callouts[kind] = { ...callouts[kind], label: override };
  }
  return { ...base, callouts };
}
