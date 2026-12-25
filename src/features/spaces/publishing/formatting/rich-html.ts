import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { PublishSourceCitation } from "../../../../shared/contracts/generated/spaces/PublishSourceCitation";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { renderCodeWindowHtml } from "./code-highlight";
import { type CalloutKind, getRichArticleTheme, type RichArticleTheme } from "./themes";

const CALLOUT_KINDS = new Set<CalloutKind>(["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"]);
const CJK_CLASS = "\\u4E00-\\u9FFF\\u3400-\\u4DBF";
const CJK_LATIN_RE = new RegExp(`([${CJK_CLASS}])([A-Za-z0-9])`, "gu");
const LATIN_CJK_RE = new RegExp(`([A-Za-z0-9])([${CJK_CLASS}])`, "gu");
const FILE_ALT_RE = /\.(?:png|jpe?g|webp|gif|svg|avif)$/iu;

function escapeHtml(raw: string): string {
  return raw.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function addOpticalCjkSpacing(text: string): string {
  return text.replace(CJK_LATIN_RE, "$1 $2").replace(LATIN_CJK_RE, "$1 $2");
}

function padTwo(num: number): string {
  return String(num).padStart(2, "0");
}

function buildAssetUrlLookup(assets: readonly StagedPublishAsset[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const asset of assets) {
    map.set(toDesktopAssetUrl(asset.assetPath), asset.assetId);
    map.set(asset.assetPath, asset.assetId);
    map.set(`asset://localhost/${encodeURIComponent(asset.assetPath)}`, asset.assetId);
  }
  return map;
}

function createMarkdownRenderer(theme: RichArticleTheme, assets: readonly StagedPublishAsset[]): MarkdownIt {
  const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: true });
  const assetLookup = buildAssetUrlLookup(assets);
  let figureIndex = 0;

  md.renderer.rules.fence = (tokens, idx) => renderCodeWindowHtml(tokens[idx]!.content, tokens[idx]!.info || "", theme);
  md.renderer.rules.code_block = (tokens, idx) => renderCodeWindowHtml(tokens[idx]!.content, "", theme);
  md.renderer.rules.hr = () =>
    `<section style="${theme.hrWrapStyle}"><span style="${theme.hrLineStyle}"></span><span style="${theme.hrGlyphStyle}">✦</span><span style="${theme.hrLineStyle}"></span></section>`;

  md.renderer.rules.image = (tokens, idx) => {
    const token = tokens[idx]!;
    const src = token.attrGet("src") ?? "";
    const alt = token.content.trim();
    const assetId = assetLookup.get(src);
    const dataAttr = assetId ? ` data-knovum-asset-id="${escapeHtml(assetId)}"` : "";
    const captionHtml =
      alt.length > 0 && !FILE_ALT_RE.test(alt)
        ? `<figcaption style="${theme.figcaptionStyle}"><span style="${theme.figIndexStyle}">FIG.${padTwo(++figureIndex)}</span>${escapeHtml(addOpticalCjkSpacing(alt))}</figcaption>`
        : "";
    return `<figure style="${theme.figureStyle}"><section style="${theme.imgFrameStyle}"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${dataAttr} style="${theme.imgStyle}" /></section>${captionHtml}</figure>`;
  };
  return md;
}

function transformCalloutBlockquotes(html: string, theme: RichArticleTheme): string {
  return html.replace(
    /<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<br\s*\/?>|\n|\s)*([\s\S]*?)<\/blockquote>/giu,
    (_full, rawKind: string, innerHtml: string) => {
      const kind = rawKind.toUpperCase() as CalloutKind;
      if (!CALLOUT_KINDS.has(kind)) return _full;
      const style = theme.callouts[kind];
      return `<section style="${style.containerStyle}"><p style="${style.titleStyle}">${style.tag} · ${style.label}</p><p style="margin:0;">${innerHtml}</section>`;
    },
  );
}

interface FootnoteEntry {
  label: string;
  url: string | null;
}

function extractInlineLinksToFootnotes(
  html: string,
  citations: readonly PublishSourceCitation[],
  theme: RichArticleTheme,
): { html: string; footnotes: FootnoteEntry[] } {
  const footnotes: FootnoteEntry[] = [];
  const urlIndexMap = new Map<string, number>();
  const register = (label: string, url: string | null): number => {
    if (url && urlIndexMap.has(url)) return urlIndexMap.get(url)!;
    const idx = footnotes.length + 1;
    footnotes.push({ label, url });
    if (url) urlIndexMap.set(url, idx);
    return idx;
  };
  const rewritten = html.replace(
    /<a\s+[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/giu,
    (_full, url: string, innerHtml: string) => {
      const cleanLabel = innerHtml.replace(/<[^>]+>/gu, "").trim() || url;
      const idx = register(cleanLabel, url.replaceAll("&amp;", "&"));
      return `<span style="${theme.linkTextStyle}">${innerHtml}</span><sup style="${theme.footnoteSupStyle}">[${idx}]</sup>`;
    },
  );
  for (const cite of citations) register(cite.label, cite.url);
  return { html: rewritten, footnotes };
}

function applyEditorialLists(html: string, theme: RichArticleTheme): string {
  const styledUl = html.replace(
    /<ul>([\s\S]*?)<\/ul>/gu,
    (_m, inner: string) =>
      `<ul style="${theme.ulStyle}">${inner.replace(/<li>/gu, `<li style="${theme.liStyle}"><span style="${theme.ulBulletStyle}">▪</span>`)}</ul>`,
  );
  return styledUl.replace(/<ol>([\s\S]*?)<\/ol>/gu, (_m, inner: string) => {
    let idx = 0;
    const items = inner.replace(/<li>/gu, () => `<li style="${theme.liStyle}"><span style="${theme.olNumStyle}">${padTwo(++idx)}.</span>`);
    return `<ol style="${theme.olStyle}">${items}</ol>`;
  });
}

function applyZebraTables(html: string, theme: RichArticleTheme): string {
  return html.replace(/<table>([\s\S]*?)<\/table>/gu, (_full, inner: string) => {
    let rowIdx = 0;
    const styledInner = inner
      .replace(/<tbody>([\s\S]*?)<\/tbody>/gu, (_tb, bodyInner: string) => {
        const striped = bodyInner.replace(/<tr>([\s\S]*?)<\/tr>/gu, (_tr, cells: string) => {
          const tdStyle = rowIdx++ % 2 === 1 ? theme.tdAltStyle : theme.tdStyle;
          return `<tr>${cells.replaceAll("<td>", `<td style="${tdStyle}">`)}</tr>`;
        });
        return `<tbody>${striped}</tbody>`;
      })
      .replaceAll("<th>", `<th style="${theme.thStyle}">`);
    return `<section style="${theme.tableWrapStyle}"><table style="${theme.tableStyle}">${styledInner}</table></section>`;
  });
}

function applyEditorialTagStyles(html: string, theme: RichArticleTheme): string {
  let chapterIndex = 0;
  return applyEditorialLists(applyZebraTables(html, theme), theme)
    .replace(/<h1>([\s\S]*?)<\/h1>/gu, (_m, inner: string) => `<h1 style="${theme.h1Style}">${inner}</h1><span style="${theme.h1RuleStyle}"></span>`)
    .replace(/<h2>([\s\S]*?)<\/h2>/gu, (_m, inner: string) => `<section style="${theme.h2WrapStyle}"><span style="${theme.h2IndexStyle}">${padTwo(++chapterIndex)}</span><h2 style="${theme.h2TitleStyle}">${inner}</h2><span style="${theme.h2HairlineStyle}"></span></section>`)
    .replace(/<h3>([\s\S]*?)<\/h3>/gu, (_m, inner: string) => `<h3 style="${theme.h3Style}"><span style="${theme.h3DiamondStyle}">◆</span>${inner}</h3>`)
    .replace(/<blockquote>([\s\S]*?)<\/blockquote>/gu, (_m, inner: string) => `<blockquote style="${theme.blockquoteStyle}"><span style="${theme.blockquoteMarkStyle}">“</span>${inner}</blockquote>`)
    .replaceAll("<p>", `<p style="${theme.pStyle}">`)
    .replaceAll("<strong>", `<strong style="${theme.strongStyle}">`)
    .replaceAll("<em>", `<em style="${theme.emStyle}">`)
    .replaceAll("<code>", `<code style="${theme.codeInlineStyle}">`)
    .replace(/<p style="[^"]*">(<figure\b[\s\S]*?<\/figure>)<\/p>/gu, "$1");
}

function applyEditorialTextPolish(html: string, theme: RichArticleTheme): string {
  return html
    .split(/(<pre\b[\s\S]*?<\/pre>|<code\b[\s\S]*?<\/code>|<[^>]+>)/gu)
    .map((segment) =>
      segment.startsWith("<")
        ? segment
        : addOpticalCjkSpacing(segment).replace(/==([^=\n]+)==/gu, `<span style="${theme.markStyle}">$1</span>`),
    )
    .join("");
}

function buildFootnotesHtml(footnotes: readonly FootnoteEntry[], theme: RichArticleTheme, headingLabel: string): string {
  if (footnotes.length === 0) return "";
  const items = footnotes
    .map((item, idx) => {
      const label = escapeHtml(addOpticalCjkSpacing(item.label));
      const urlHtml = item.url ? `<span style="${theme.footerUrlStyle}">${escapeHtml(item.url)}</span>` : "";
      return `<p style="${theme.footerItemStyle}"><span style="${theme.footerBadgeStyle}">[${padTwo(idx + 1)}]</span>${label}${urlHtml}</p>`;
    })
    .join("");
  return `<section style="${theme.footerStyle}"><p style="${theme.footerEyebrowStyle}">REFERENCES</p><p style="${theme.footerHeadingStyle}">${escapeHtml(headingLabel)}</p>${items}</section>`;
}

export function appendMarkdownCitations(
  markdown: string,
  citations: readonly PublishSourceCitation[],
  headingLabel = "References",
): string {
  if (citations.length === 0) return markdown.trim();
  const lines = citations.map((cite, idx) =>
    cite.url ? `${idx + 1}. [${cite.label}](${cite.url})` : `${idx + 1}. ${cite.label}`,
  );
  return `${markdown.trim()}\n\n---\n\n### ${headingLabel}\n\n${lines.join("\n")}`;
}

export function renderStyledPublishHtml(options: {
  markdown: string;
  themeId?: string | null;
  citations?: readonly PublishSourceCitation[];
  citationsHeading?: string;
  assets?: readonly StagedPublishAsset[];
}): string {
  const theme = getRichArticleTheme();
  const md = createMarkdownRenderer(theme, options.assets ?? []);
  const cleaned = (options.markdown || "").replace(/^:::gallery[^\n]*\n/gmu, "").replace(/^:::\s*$/gmu, "");
  const withCallouts = transformCalloutBlockquotes(md.render(cleaned), theme);
  const { html: withFootnotes, footnotes } = extractInlineLinksToFootnotes(withCallouts, options.citations ?? [], theme);
  const styledBody = applyEditorialTextPolish(applyEditorialTagStyles(withFootnotes, theme), theme);
  const footer = buildFootnotesHtml(footnotes, theme, options.citationsHeading ?? "References");
  const safeInner = DOMPurify.sanitize(`${styledBody}${footer}`, {
    ADD_ATTR: ["style", "target", "rel", "data-knovum-asset-id"],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|asset|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/iu,
  });
  return `<section data-knovum-theme="${theme.id}" style="${theme.wrapperStyle}">${safeInner}</section>`;
}

function normalizeMarkdownTableLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return line;
  if (/^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/u.test(trimmed)) return null;
  if (!/^\|.*\|$/u.test(trimmed)) return line;
  const cells = trimmed.replace(/^\|/u, "").replace(/\|$/u, "").split("|").map((c) => c.trim()).filter(Boolean);
  return cells.length > 0 ? cells.join(" · ") : null;
}

export function markdownToCleanPlainText(markdown: string, citations: readonly PublishSourceCitation[] = []): string {
  const normalizedLines = markdown
    .replace(/```[^\n]*\n([\s\S]*?)```/gu, "$1")
    .replace(/^:::gallery[^\n]*\n/gmu, "")
    .replace(/^:::\s*$/gmu, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/gu, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/gu, "$1 ($2)")
    .replace(/^>\s*\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/gimu, "")
    .split("\n")
    .map(normalizeMarkdownTableLine)
    .filter((line): line is string => line !== null)
    .join("\n");

  let text = normalizedLines
    .replace(/^#{1,6}\s+/gmu, "")
    .replace(/(\*\*|__|==)(.*?)\1/gu, "$2")
    .replace(/(\*|_)(.*?)\1/gu, "$2")
    .replace(/`([^`]+)`/gu, "$1")
    .replace(/^>\s?/gmu, "")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();

  if (citations.length > 0) {
    const refs = citations
      .map((cite, idx) => (cite.url ? `[${idx + 1}] ${cite.label}: ${cite.url}` : `[${idx + 1}] ${cite.label}`))
      .join("\n");
    text = text ? `${text}\n\n${refs}` : refs;
  }
  return text;
}
