import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { PublishSourceCitation } from "../../../../shared/contracts/generated/spaces/PublishSourceCitation";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getRichArticleTheme, type RichArticleTheme } from "./themes";

const markdownEngine = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  typographer: true,
});

const CALLOUT_LABELS: Record<string, string> = {
  NOTE: "注记",
  TIP: "提示",
  IMPORTANT: "重点",
  WARNING: "注意",
  CAUTION: "警示",
};

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function preprocessMarkdownForPublish(markdown: string): string {
  return markdown
    .replace(/^:::gallery[^\n]*\n/gmu, "")
    .replace(/^:::\s*$/gmu, "")
    .replace(
      /^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/gimu,
      (_match, kind: string) => `> **${CALLOUT_LABELS[kind.toUpperCase()] ?? kind}**`,
    );
}

function buildAssetUrlLookup(assets: readonly StagedPublishAsset[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const asset of assets) {
    map.set(toDesktopAssetUrl(asset.assetPath), asset.assetId);
    map.set(asset.assetPath, asset.assetId);
    const macUrl = `asset://localhost/${encodeURIComponent(asset.assetPath)}`;
    map.set(macUrl, asset.assetId);
  }
  return map;
}

function tagInlineImages(html: string, assets: readonly StagedPublishAsset[]): string {
  const lookup = buildAssetUrlLookup(assets);
  const imgStyle = "max-width:100%;height:auto;border-radius:8px;margin:14px 0;display:block;";
  return html.replace(
    /<img\b([^>]*?)src="([^"]+)"([^>]*)>/giu,
    (_full, before: string, src: string, after: string) => {
      const decodedSrc = src.replaceAll("&amp;", "&");
      const assetId = lookup.get(decodedSrc);
      const dataAttr = assetId ? ` data-knovum-asset-id="${escapeHtml(assetId)}"` : "";
      return `<img${before}src="${src}"${dataAttr} style="${imgStyle}"${after}>`;
    },
  );
}

function applyInlineTagStyles(html: string, theme: RichArticleTheme): string {
  return html
    .replaceAll("<h1>", `<h1 style="${theme.h1Style}">`)
    .replaceAll("<h2>", `<h2 style="${theme.h2Style}">`)
    .replaceAll("<h3>", `<h3 style="${theme.h3Style}">`)
    .replaceAll("<p>", `<p style="${theme.pStyle}">`)
    .replaceAll("<blockquote>", `<blockquote style="${theme.blockquoteStyle}">`)
    .replaceAll("<ul>", `<ul style="${theme.listStyle}">`)
    .replaceAll("<ol>", `<ol style="${theme.listStyle}">`)
    .replaceAll("<li>", `<li style="${theme.liStyle}">`)
    .replaceAll("<hr>", `<hr style="${theme.hrStyle}" />`)
    .replaceAll("<table>", `<table style="${theme.tableStyle}">`)
    .replaceAll("<th>", `<th style="${theme.thStyle}">`)
    .replaceAll("<td>", `<td style="${theme.tdStyle}">`)
    .replaceAll("<a ", `<a style="${theme.linkStyle}" `)
    .replaceAll(
      "<pre><code",
      `<pre style="${theme.codeBlockStyle}"><code style="font-family:inherit;background:transparent;color:inherit;padding:0;"`,
    )
    .replace(/<code>/gu, `<code style="${theme.codeInlineStyle}">`);
}

function buildCitationsHtml(
  citations: readonly PublishSourceCitation[],
  theme: RichArticleTheme,
  headingLabel: string,
): string {
  if (citations.length === 0) return "";
  const items = citations
    .map((cite, idx) => {
      const label = escapeHtml(cite.label);
      const link = cite.url
        ? `<a style="${theme.linkStyle}" href="${escapeHtml(cite.url)}" target="_blank" rel="noopener noreferrer">${label}</a>`
        : label;
      return `<li style="${theme.liStyle}">[${idx + 1}] ${link}</li>`;
    })
    .join("");
  return `<section style="${theme.footerStyle}"><p style="margin:0 0 6px;font-weight:600;">${escapeHtml(headingLabel)}</p><ol style="margin:0;padding-left:18px;">${items}</ol></section>`;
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
  const theme = getRichArticleTheme(options.themeId);
  const cleanedMarkdown = preprocessMarkdownForPublish(options.markdown || "");
  const rawHtml = markdownEngine.render(cleanedMarkdown);
  const withImages = tagInlineImages(rawHtml, options.assets ?? []);
  const styledBody = applyInlineTagStyles(withImages, theme);
  const footer = buildCitationsHtml(options.citations ?? [], theme, options.citationsHeading ?? "References");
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
  const cells = trimmed
    .replace(/^\|/u, "")
    .replace(/\|$/u, "")
    .split("|")
    .map((cell) => cell.trim())
    .filter(Boolean);
  return cells.length > 0 ? cells.join(" · ") : null;
}

export function markdownToCleanPlainText(
  markdown: string,
  citations: readonly PublishSourceCitation[] = [],
): string {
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
    .replace(/(\*\*|__)(.*?)\1/gu, "$2")
    .replace(/(\*|_)(.*?)\1/gu, "$2")
    .replace(/`([^`]+)`/gu, "$1")
    .replace(/^>\s?/gmu, "")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();

  if (citations.length > 0) {
    const refs = citations
      .map((cite, idx) =>
        cite.url ? `[${idx + 1}] ${cite.label}: ${cite.url}` : `[${idx + 1}] ${cite.label}`,
      )
      .join("\n");
    text = text ? `${text}\n\n${refs}` : refs;
  }
  return text;
}
