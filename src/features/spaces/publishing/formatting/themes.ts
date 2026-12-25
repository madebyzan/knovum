export type RichArticleThemeId = "knovum-editorial";

export const DEFAULT_RICH_ARTICLE_THEME_ID: RichArticleThemeId = "knovum-editorial";

export type CalloutKind = "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";

export interface CalloutThemeStyle {
  readonly label: string;
  readonly containerStyle: string;
  readonly titleStyle: string;
}

export interface RichArticleTheme {
  readonly id: RichArticleThemeId;
  readonly wrapperStyle: string;
  readonly h1Style: string;
  readonly h2Style: string;
  readonly h2RuleTrackStyle: string;
  readonly h2RuleAccentStyle: string;
  readonly h3Style: string;
  readonly h3AccentStyle: string;
  readonly pStyle: string;
  readonly strongStyle: string;
  readonly emStyle: string;
  readonly blockquoteStyle: string;
  readonly codeInlineStyle: string;
  readonly codeWindowStyle: string;
  readonly codeHeaderStyle: string;
  readonly codeLangStyle: string;
  readonly codePreStyle: string;
  readonly listStyle: string;
  readonly liStyle: string;
  readonly hrDividerStyle: string;
  readonly linkTextStyle: string;
  readonly footnoteSupStyle: string;
  readonly figureStyle: string;
  readonly imgStyle: string;
  readonly figcaptionStyle: string;
  readonly tableWrapStyle: string;
  readonly tableStyle: string;
  readonly thStyle: string;
  readonly tdStyle: string;
  readonly tdAltStyle: string;
  readonly footerStyle: string;
  readonly footerHeadingStyle: string;
  readonly footerItemStyle: string;
  readonly footerUrlStyle: string;
  readonly callouts: Record<CalloutKind, CalloutThemeStyle>;
}

const FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif";
const FONT_MONO =
  "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, 'Liberation Mono', monospace";

const INK_PRIMARY = "#14161A";
const INK_BODY = "#2B2D33";
const INK_MUTED = "#525866";
const INK_CAPTION = "#86909C";
const ACCENT = "#0F766E";
const BORDER = "#EAECEF";

export const KNOVUM_EDITORIAL_THEME: RichArticleTheme = {
  id: DEFAULT_RICH_ARTICLE_THEME_ID,
  wrapperStyle: `font-family:${FONT_SANS};font-size:15.5px;line-height:1.85;letter-spacing:0.04em;color:${INK_BODY};background:#FFFFFF;padding:6px 4px;word-break:break-word;text-align:justify;`,
  h1Style: `font-size:22px;font-weight:700;line-height:1.38;letter-spacing:0.02em;color:${INK_PRIMARY};text-align:center;margin:34px 0 20px;`,
  h2Style: `font-size:19px;font-weight:700;line-height:1.4;letter-spacing:0.02em;color:${INK_PRIMARY};margin:34px 0 16px;text-align:left;`,
  h2RuleTrackStyle: `display:block;margin-top:8px;height:2px;background:${BORDER};border-radius:1px;overflow:hidden;`,
  h2RuleAccentStyle: `display:block;width:32px;height:2px;background:${INK_PRIMARY};border-radius:1px;`,
  h3Style: `font-size:16.5px;font-weight:600;line-height:1.45;letter-spacing:0.02em;color:#1F2329;margin:26px 0 12px;text-align:left;`,
  h3AccentStyle: `display:inline-block;width:4px;height:14px;border-radius:2px;background:${ACCENT};margin-right:8px;vertical-align:-2px;`,
  pStyle: `margin:0 0 18px;color:${INK_BODY};line-height:1.85;`,
  strongStyle: `font-weight:600;color:${INK_PRIMARY};`,
  emStyle: `font-style:italic;color:${INK_MUTED};`,
  blockquoteStyle: `margin:20px 0;padding:14px 18px;border-left:3px solid #1F2329;background:#F7F8FA;color:${INK_MUTED};border-radius:0 8px 8px 0;font-size:14.5px;line-height:1.8;`,
  codeInlineStyle: `font-family:${FONT_MONO};font-size:13.5px;padding:1.5px 6px;margin:0 2px;border-radius:4px;background:#F2F4F7;color:#C2410C;border:1px solid #E5E7EB;letter-spacing:0;`,
  codeWindowStyle: `margin:22px 0;border-radius:10px;background:#16181D;overflow:hidden;border:1px solid #262932;`,
  codeHeaderStyle: `padding:9px 14px;background:#1E2128;border-bottom:1px solid #2A2E38;line-height:1;`,
  codeLangStyle: `float:right;font-family:${FONT_MONO};font-size:11px;font-weight:600;letter-spacing:0.06em;color:#8B949E;text-transform:uppercase;line-height:12px;`,
  codePreStyle: `margin:0;padding:14px 16px;font-family:${FONT_MONO};font-size:13px;line-height:1.68;color:#E6EDF3;background:#16181D;overflow-x:auto;letter-spacing:0;white-space:pre;text-align:left;`,
  listStyle: `margin:0 0 18px;padding-left:22px;color:${INK_BODY};`,
  liStyle: `margin:6px 0;line-height:1.8;`,
  hrDividerStyle: `margin:30px 0;text-align:center;color:#B8C0CC;font-size:14px;letter-spacing:10px;line-height:1;user-select:none;`,
  linkTextStyle: `color:${INK_PRIMARY};border-bottom:1px solid #94A3B8;padding-bottom:1px;text-decoration:none;`,
  footnoteSupStyle: `color:${ACCENT};font-size:11px;font-weight:600;margin-left:2px;letter-spacing:0;`,
  figureStyle: `margin:22px 0;text-align:center;`,
  imgStyle: `max-width:100%;height:auto;border-radius:8px;border:1px solid rgba(15,23,42,0.06);display:block;margin:0 auto;`,
  figcaptionStyle: `margin-top:8px;font-size:12.5px;line-height:1.5;color:${INK_CAPTION};text-align:center;letter-spacing:0.02em;`,
  tableWrapStyle: `margin:20px 0;overflow-x:auto;border-radius:8px;border:1px solid ${BORDER};`,
  tableStyle: `width:100%;border-collapse:collapse;font-size:13.5px;line-height:1.6;text-align:left;letter-spacing:0.01em;`,
  thStyle: `padding:10px 12px;background:#F5F6F8;color:${INK_PRIMARY};font-weight:600;border-bottom:1px solid #DFE3E8;`,
  tdStyle: `padding:9px 12px;color:${INK_BODY};border-bottom:1px solid ${BORDER};background:#FFFFFF;`,
  tdAltStyle: `padding:9px 12px;color:${INK_BODY};border-bottom:1px solid ${BORDER};background:#FAFBFC;`,
  footerStyle: `margin-top:34px;padding-top:18px;border-top:1px solid ${BORDER};font-size:12.5px;line-height:1.7;color:${INK_MUTED};letter-spacing:0.02em;text-align:left;`,
  footerHeadingStyle: `margin:0 0 10px;font-size:13px;font-weight:600;color:${INK_PRIMARY};letter-spacing:0.04em;`,
  footerItemStyle: `margin:4px 0;word-break:break-all;`,
  footerUrlStyle: `color:${ACCENT};font-family:${FONT_MONO};font-size:11.5px;margin-left:6px;`,
  callouts: {
    NOTE: {
      label: "注记",
      containerStyle: `margin:20px 0;padding:14px 16px;border-radius:8px;border-left:3px solid #3B82F6;background:#F5F8FF;color:#334155;font-size:14.5px;line-height:1.8;`,
      titleStyle: `margin:0 0 6px;font-size:13px;font-weight:600;color:#1D4ED8;letter-spacing:0.04em;`,
    },
    TIP: {
      label: "提示",
      containerStyle: `margin:20px 0;padding:14px 16px;border-radius:8px;border-left:3px solid #059669;background:#F2FBF6;color:#274437;font-size:14.5px;line-height:1.8;`,
      titleStyle: `margin:0 0 6px;font-size:13px;font-weight:600;color:#047857;letter-spacing:0.04em;`,
    },
    IMPORTANT: {
      label: "重点",
      containerStyle: `margin:20px 0;padding:14px 16px;border-radius:8px;border-left:3px solid #6366F1;background:#F5F5FF;color:#312E81;font-size:14.5px;line-height:1.8;`,
      titleStyle: `margin:0 0 6px;font-size:13px;font-weight:600;color:#4338CA;letter-spacing:0.04em;`,
    },
    WARNING: {
      label: "注意",
      containerStyle: `margin:20px 0;padding:14px 16px;border-radius:8px;border-left:3px solid #D97706;background:#FFFBEB;color:#5C3D12;font-size:14.5px;line-height:1.8;`,
      titleStyle: `margin:0 0 6px;font-size:13px;font-weight:600;color:#B45309;letter-spacing:0.04em;`,
    },
    CAUTION: {
      label: "警示",
      containerStyle: `margin:20px 0;padding:14px 16px;border-radius:8px;border-left:3px solid #DC2626;background:#FFF5F5;color:#5B2121;font-size:14.5px;line-height:1.8;`,
      titleStyle: `margin:0 0 6px;font-size:13px;font-weight:600;color:#B91C1C;letter-spacing:0.04em;`,
    },
  },
};

export const RICH_ARTICLE_THEMES: readonly RichArticleTheme[] = [KNOVUM_EDITORIAL_THEME];

export function getRichArticleTheme(): RichArticleTheme {
  return KNOVUM_EDITORIAL_THEME;
}
