export type RichArticleThemeId = "knovum-editorial";

export const DEFAULT_RICH_ARTICLE_THEME_ID: RichArticleThemeId = "knovum-editorial";

export type CalloutKind = "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";

export interface CalloutThemeStyle {
  readonly label: string;
  readonly tag: string;
  readonly containerStyle: string;
  readonly titleStyle: string;
}

export interface RichArticleTheme {
  readonly id: RichArticleThemeId;
  readonly wrapperStyle: string;
  readonly h1Style: string;
  readonly h1RuleStyle: string;
  readonly h2WrapStyle: string;
  readonly h2IndexStyle: string;
  readonly h2TitleStyle: string;
  readonly h2HairlineStyle: string;
  readonly h3Style: string;
  readonly h3DiamondStyle: string;
  readonly pStyle: string;
  readonly strongStyle: string;
  readonly emStyle: string;
  readonly markStyle: string;
  readonly blockquoteStyle: string;
  readonly blockquoteMarkStyle: string;
  readonly codeInlineStyle: string;
  readonly codeWindowStyle: string;
  readonly codeHeaderStyle: string;
  readonly codeLangStyle: string;
  readonly codePreStyle: string;
  readonly ulStyle: string;
  readonly olStyle: string;
  readonly liStyle: string;
  readonly ulBulletStyle: string;
  readonly olNumStyle: string;
  readonly hrWrapStyle: string;
  readonly hrLineStyle: string;
  readonly hrGlyphStyle: string;
  readonly linkTextStyle: string;
  readonly footnoteSupStyle: string;
  readonly figureStyle: string;
  readonly imgFrameStyle: string;
  readonly imgStyle: string;
  readonly figcaptionStyle: string;
  readonly figIndexStyle: string;
  readonly tableWrapStyle: string;
  readonly tableStyle: string;
  readonly thStyle: string;
  readonly tdStyle: string;
  readonly tdAltStyle: string;
  readonly footerStyle: string;
  readonly footerEyebrowStyle: string;
  readonly footerHeadingStyle: string;
  readonly footerItemStyle: string;
  readonly footerBadgeStyle: string;
  readonly footerUrlStyle: string;
  readonly callouts: Record<CalloutKind, CalloutThemeStyle>;
}

const FONT_SERIF =
  "'Songti SC', 'STSong', 'Noto Serif SC', 'Source Han Serif SC', Georgia, 'Times New Roman', serif";
const FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', sans-serif";
const FONT_MONO =
  "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, 'Liberation Mono', monospace";

const INK_DEEP = "#1A1918";
const INK_BODY = "#2E2C29";
const INK_MUTED = "#6B665E";
const INK_FAINT = "#9A948B";
const PAPER_IVORY = "#FAF8F5";
const HAIRLINE = "#E8E3DA";
const VERMILION = "#C84B31";

export const KNOVUM_EDITORIAL_THEME: RichArticleTheme = {
  id: DEFAULT_RICH_ARTICLE_THEME_ID,
  wrapperStyle: `font-family:${FONT_SANS};font-size:15.5px;line-height:1.9;letter-spacing:0.045em;color:${INK_BODY};background:#FFFFFF;padding:8px 4px;word-break:break-word;text-align:justify;`,
  h1Style: `font-family:${FONT_SERIF};font-size:23px;font-weight:700;line-height:1.4;letter-spacing:0.04em;color:${INK_DEEP};text-align:center;margin:38px 0 12px;`,
  h1RuleStyle: `display:block;width:36px;height:2px;background:${VERMILION};margin:0 auto 24px;border-radius:1px;`,
  h2WrapStyle: `margin:40px 0 18px;text-align:left;`,
  h2IndexStyle: `display:block;font-family:${FONT_MONO};font-size:11px;font-weight:700;letter-spacing:0.18em;color:${VERMILION};margin-bottom:5px;line-height:1;`,
  h2TitleStyle: `display:block;font-family:${FONT_SERIF};font-size:20px;font-weight:700;line-height:1.4;letter-spacing:0.03em;color:${INK_DEEP};`,
  h2HairlineStyle: `display:block;margin-top:10px;height:1px;background:${HAIRLINE};`,
  h3Style: `font-family:${FONT_SANS};font-size:16px;font-weight:600;line-height:1.5;letter-spacing:0.03em;color:${INK_DEEP};margin:28px 0 12px;text-align:left;`,
  h3DiamondStyle: `color:${VERMILION};font-size:10px;margin-right:8px;vertical-align:2px;`,
  pStyle: `margin:0 0 19px;color:${INK_BODY};line-height:1.9;`,
  strongStyle: `font-weight:600;color:${INK_DEEP};`,
  emStyle: `font-family:${FONT_SERIF};font-style:italic;color:${INK_MUTED};`,
  markStyle: `background:linear-gradient(transparent 56%, rgba(200,75,49,0.16) 56%);padding:0 3px;color:${INK_DEEP};font-weight:500;`,
  blockquoteStyle: `margin:26px 0;padding:18px 20px 16px;background:${PAPER_IVORY};border-top:1px solid ${HAIRLINE};border-bottom:1px solid ${HAIRLINE};font-family:${FONT_SERIF};font-size:15px;line-height:1.88;color:#3E3A35;text-align:left;`,
  blockquoteMarkStyle: `display:block;font-family:Georgia, serif;font-size:30px;line-height:0.6;color:${VERMILION};margin-bottom:10px;font-weight:700;`,
  codeInlineStyle: `font-family:${FONT_MONO};font-size:13px;padding:1.5px 6px;margin:0 2px;border-radius:3px;background:#F4EFE6;color:#A63A24;border:1px solid #E8DFD1;letter-spacing:0;`,
  codeWindowStyle: `margin:24px 0;border-radius:8px;background:#1C1B1A;overflow:hidden;border:1px solid #2E2C29;`,
  codeHeaderStyle: `padding:9px 14px;background:#242220;border-bottom:1px solid #302D2A;line-height:1;`,
  codeLangStyle: `float:right;font-family:${FONT_MONO};font-size:10.5px;font-weight:600;letter-spacing:0.1em;color:#9A948B;text-transform:uppercase;line-height:12px;`,
  codePreStyle: `margin:0;padding:15px 16px;font-family:${FONT_MONO};font-size:12.8px;line-height:1.7;color:#EDEAE4;background:#1C1B1A;overflow-x:auto;letter-spacing:0;white-space:pre;text-align:left;`,
  ulStyle: `margin:0 0 20px;padding:0;list-style:none;color:${INK_BODY};`,
  olStyle: `margin:0 0 20px;padding:0;list-style:none;color:${INK_BODY};`,
  liStyle: `margin:8px 0;line-height:1.85;padding-left:2px;`,
  ulBulletStyle: `display:inline-block;color:${VERMILION};font-size:11px;margin-right:9px;vertical-align:1px;`,
  olNumStyle: `display:inline-block;font-family:${FONT_MONO};font-size:12px;font-weight:600;color:${VERMILION};margin-right:8px;letter-spacing:0.02em;`,
  hrWrapStyle: `margin:34px 0;text-align:center;line-height:1;`,
  hrLineStyle: `display:inline-block;width:28px;height:1px;background:${HAIRLINE};vertical-align:middle;`,
  hrGlyphStyle: `display:inline-block;margin:0 12px;font-size:11px;color:${VERMILION};vertical-align:middle;`,
  linkTextStyle: `color:${INK_DEEP};border-bottom:1px solid #C9C1B5;padding-bottom:1px;text-decoration:none;`,
  footnoteSupStyle: `font-family:${FONT_MONO};color:${VERMILION};font-size:10.5px;font-weight:600;margin-left:2px;letter-spacing:0;`,
  figureStyle: `margin:26px 0;text-align:center;`,
  imgFrameStyle: `display:block;padding:5px;background:${PAPER_IVORY};border:1px solid ${HAIRLINE};border-radius:6px;`,
  imgStyle: `max-width:100%;height:auto;border-radius:4px;display:block;margin:0 auto;`,
  figcaptionStyle: `margin-top:9px;font-size:12px;line-height:1.55;color:${INK_MUTED};text-align:center;letter-spacing:0.03em;`,
  figIndexStyle: `font-family:${FONT_MONO};font-size:10.5px;font-weight:700;color:${VERMILION};letter-spacing:0.1em;margin-right:6px;`,
  tableWrapStyle: `margin:24px 0;overflow-x:auto;border-top:2px solid ${INK_DEEP};border-bottom:1.5px solid ${INK_DEEP};`,
  tableStyle: `width:100%;border-collapse:collapse;font-size:13.5px;line-height:1.65;text-align:left;letter-spacing:0.015em;`,
  thStyle: `padding:10px 12px;background:${PAPER_IVORY};color:${INK_DEEP};font-weight:600;border-bottom:1px solid #D5CEC3;font-size:12.5px;letter-spacing:0.04em;`,
  tdStyle: `padding:9px 12px;color:${INK_BODY};border-bottom:1px solid #EFECE6;background:#FFFFFF;`,
  tdAltStyle: `padding:9px 12px;color:${INK_BODY};border-bottom:1px solid #EFECE6;background:#FCFBF9;`,
  footerStyle: `margin-top:42px;padding:18px 20px;background:${PAPER_IVORY};border-top:2px solid ${INK_DEEP};border-bottom:1px solid ${HAIRLINE};font-size:12.5px;line-height:1.75;color:${INK_MUTED};letter-spacing:0.02em;text-align:left;`,
  footerEyebrowStyle: `margin:0 0 2px;font-family:${FONT_MONO};font-size:10px;font-weight:700;letter-spacing:0.16em;color:${VERMILION};text-transform:uppercase;`,
  footerHeadingStyle: `margin:0 0 12px;font-family:${FONT_SERIF};font-size:14px;font-weight:700;color:${INK_DEEP};letter-spacing:0.04em;`,
  footerItemStyle: `margin:6px 0;word-break:break-all;`,
  footerBadgeStyle: `font-family:${FONT_MONO};font-size:11px;font-weight:700;color:${VERMILION};margin-right:6px;`,
  footerUrlStyle: `display:block;color:${INK_FAINT};font-family:${FONT_MONO};font-size:11px;margin-top:1px;padding-left:26px;`,
  callouts: {
    NOTE: {
      label: "注记",
      tag: "NOTE",
      containerStyle: `margin:22px 0;padding:15px 18px;background:${PAPER_IVORY};border-left:2.5px solid ${INK_DEEP};border-top:1px solid ${HAIRLINE};border-right:1px solid ${HAIRLINE};border-bottom:1px solid ${HAIRLINE};font-size:14.5px;line-height:1.82;color:${INK_BODY};`,
      titleStyle: `margin:0 0 6px;font-family:${FONT_MONO};font-size:11px;font-weight:700;letter-spacing:0.12em;color:${INK_DEEP};`,
    },
    TIP: {
      label: "提示",
      tag: "TIP",
      containerStyle: `margin:22px 0;padding:15px 18px;background:#F5F9F6;border-left:2.5px solid #2D6A4F;border-top:1px solid #E1ECE5;border-right:1px solid #E1ECE5;border-bottom:1px solid #E1ECE5;font-size:14.5px;line-height:1.82;color:#273B31;`,
      titleStyle: `margin:0 0 6px;font-family:${FONT_MONO};font-size:11px;font-weight:700;letter-spacing:0.12em;color:#2D6A4F;`,
    },
    IMPORTANT: {
      label: "重点",
      tag: "KEY",
      containerStyle: `margin:22px 0;padding:15px 18px;background:#FDF7F5;border-left:2.5px solid ${VERMILION};border-top:1px solid #F0DDD7;border-right:1px solid #F0DDD7;border-bottom:1px solid #F0DDD7;font-size:14.5px;line-height:1.82;color:#3B241E;`,
      titleStyle: `margin:0 0 6px;font-family:${FONT_MONO};font-size:11px;font-weight:700;letter-spacing:0.12em;color:${VERMILION};`,
    },
    WARNING: {
      label: "注意",
      tag: "WARN",
      containerStyle: `margin:22px 0;padding:15px 18px;background:#FCF9F2;border-left:2.5px solid #B4690E;border-top:1px solid #EFE5CF;border-right:1px solid #EFE5CF;border-bottom:1px solid #EFE5CF;font-size:14.5px;line-height:1.82;color:#47351B;`,
      titleStyle: `margin:0 0 6px;font-family:${FONT_MONO};font-size:11px;font-weight:700;letter-spacing:0.12em;color:#B4690E;`,
    },
    CAUTION: {
      label: "警示",
      tag: "ALERT",
      containerStyle: `margin:22px 0;padding:15px 18px;background:#FDF5F5;border-left:2.5px solid #B91C1C;border-top:1px solid #F2DCDC;border-right:1px solid #F2DCDC;border-bottom:1px solid #F2DCDC;font-size:14.5px;line-height:1.82;color:#4A1D1D;`,
      titleStyle: `margin:0 0 6px;font-family:${FONT_MONO};font-size:11px;font-weight:700;letter-spacing:0.12em;color:#B91C1C;`,
    },
  },
};

export const RICH_ARTICLE_THEMES: readonly RichArticleTheme[] = [KNOVUM_EDITORIAL_THEME];

export function getRichArticleTheme(): RichArticleTheme {
  return KNOVUM_EDITORIAL_THEME;
}
