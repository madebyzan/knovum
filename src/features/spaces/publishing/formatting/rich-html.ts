import DOMPurify from "dompurify";

import type { PublishSourceCitation } from "../../../../shared/contracts/generated/spaces/PublishSourceCitation";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "../destinations/catalog";
import type { PlatformContentCapabilities } from "../destinations/destination-spec";
import {
  addOpticalCjkSpacing,
  buildAssetUrlLookup,
  escapeHtml,
  getEditorialMarkdownRenderer,
  type EditorialRenderEnv,
} from "./editorial-md-rules";
import { decodeBasicHtmlEntities } from "./plain-text";
import { adaptMarkdownForCapabilities } from "./platform-content";
import { getRichArticleTheme, type RichArticleCalloutLabels, type RichArticleTheme } from "./themes";

const ALLOWED_PUBLISH_URI_RE =
  /^(?:(?:https?|mailto|tel|asset):|data:image\/(?:png|jpe?g|webp|gif|avif);base64,|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/iu;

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
      const cleanLabel = decodeBasicHtmlEntities(innerHtml.replace(/<[^>]+>/gu, "").trim()) || url;
      const idx = register(cleanLabel, decodeBasicHtmlEntities(url));
      return `<span style="${theme.linkTextStyle}">${innerHtml}</span><sup style="${theme.footnoteSupStyle}">[${idx}]</sup>`;
    },
  );
  for (const cite of citations) register(cite.label, cite.url);
  return { html: rewritten, footnotes };
}

function applyEditorialTextPolish(html: string, theme: RichArticleTheme): string {
  return html
    .split(/(<pre\b[\s\S]*?<\/pre>|<code\b[\s\S]*?<\/code>|<[^>]+>)/gu)
    .map((segment) =>
      segment.startsWith("<")
        ? segment
        : addOpticalCjkSpacing(segment).replace(
            /==([^=\n]+)==/gu,
            `<span style="${theme.markStyle}">$1</span>`,
          ),
    )
    .join("");
}

function buildFootnotesHtml(
  footnotes: readonly FootnoteEntry[],
  theme: RichArticleTheme,
  headingLabel: string,
): string {
  if (footnotes.length === 0) return "";
  const items = footnotes
    .map((item, idx) => {
      const label = escapeHtml(addOpticalCjkSpacing(item.label));
      const urlHtml = item.url ? `<span style="${theme.footerUrlStyle}">${escapeHtml(item.url)}</span>` : "";
      return `<p style="${theme.footerItemStyle}"><span style="${theme.footerIndexStyle}">[${idx + 1}]</span>${label}${urlHtml}</p>`;
    })
    .join("");
  return `<section style="${theme.footerStyle}"><p style="${theme.footerHeadingStyle}">${escapeHtml(headingLabel)}</p>${items}</section>`;
}

function applyExternalLinkPolicy(
  html: string,
  citations: readonly PublishSourceCitation[],
  theme: RichArticleTheme,
  policy: PlatformContentCapabilities["externalLinks"],
): { html: string; footnotes: FootnoteEntry[] } {
  if (policy === "footnotes") return extractInlineLinksToFootnotes(html, citations, theme);
  if (policy === "strip_url") {
    const stripped = html.replace(
      /<a\s+[^>]*href="https?:\/\/[^"]+"[^>]*>([\s\S]*?)<\/a>/giu,
      (_full, innerHtml: string) => {
        const plainInner = decodeBasicHtmlEntities(innerHtml.replace(/<[^>]+>/gu, "").trim());
        return /^https?:\/\//iu.test(plainInner) ? "" : innerHtml;
      },
    );
    return { html: stripped, footnotes: [] };
  }
  return {
    html,
    footnotes: citations.map((cite) => ({ label: cite.label, url: cite.url })),
  };
}

export function renderStyledPublishHtml(options: {
  markdown: string;
  themeId?: string | null;
  citations?: readonly PublishSourceCitation[];
  citationsHeading?: string;
  calloutLabels?: RichArticleCalloutLabels;
  assets?: readonly StagedPublishAsset[];
  capabilities?: PlatformContentCapabilities;
}): string {
  const caps = options.capabilities ?? getPlatformSpec("wechat_official").capabilities;
  const theme = getRichArticleTheme(options.themeId, options.calloutLabels);
  const md = getEditorialMarkdownRenderer(caps.math === "latex" ? "katex" : "unicode");
  const adapted = adaptMarkdownForCapabilities(options.markdown || "", caps);
  const env: EditorialRenderEnv = {
    theme,
    assetLookup: buildAssetUrlLookup(options.assets ?? []),
    styledCallouts: caps.callouts === "styled",
    listStack: [],
  };
  const rendered = md.render(adapted, env);
  const { html: withLinks, footnotes } = applyExternalLinkPolicy(
    rendered,
    options.citations ?? [],
    theme,
    caps.externalLinks,
  );
  const styled = applyEditorialTextPolish(withLinks, theme);
  const footer = buildFootnotesHtml(footnotes, theme, options.citationsHeading ?? "参考链接");
  const safeInner = DOMPurify.sanitize(`${styled}${footer}`, {
    ADD_ATTR: ["style", "target", "rel", "data-knovum-asset-id"],
    ALLOWED_URI_REGEXP: ALLOWED_PUBLISH_URI_RE,
  });
  return `<section data-knovum-theme="${theme.id}" style="${theme.wrapperStyle}">${safeInner}</section>`;
}
