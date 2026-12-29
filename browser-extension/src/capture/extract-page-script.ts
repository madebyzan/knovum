import { Readability } from "@mozilla/readability";

import type { ExtractedWebSection } from "../gateway/knowledge-api";

export interface RawExtractedPage {
  readonly title: string;
  readonly canonicalUrl: string;
  readonly description: string;
  readonly selectionText: string;
  readonly contentPreview: string;
  readonly sections: ExtractedWebSection[];
}

function cleanText(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/gu, " ").trim();
}

const HEADING_TAGS = new Set(["h1", "h2", "h3"]);
const BLOCK_SELECTOR = "p, li, blockquote, pre";

function parseSectionsFromHtml(html: string): ExtractedWebSection[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const sections: ExtractedWebSection[] = [];
  let heading: string | undefined;
  let parts: string[] = [];
  let totalChars = 0;

  const flush = () => {
    const joined = parts.join("\n\n").trim();
    if (joined.length >= 20) {
      sections.push({ ...(heading ? { heading } : {}), text: joined });
    }
    parts = [];
  };

  for (const node of doc.body.querySelectorAll(`h1, h2, h3, ${BLOCK_SELECTOR}`)) {
    if (totalChars >= 12_000 || sections.length >= 24) break;
    const text = cleanText(node.textContent);
    if (HEADING_TAGS.has(node.tagName.toLowerCase())) {
      if (text.length >= 4) {
        flush();
        heading = text.slice(0, 140);
      }
      continue;
    }
    if (node.querySelector(BLOCK_SELECTOR) || text.length < 24) continue;
    const chunk = text.slice(0, 1_200);
    parts.push(chunk);
    totalChars += chunk.length;
  }
  flush();
  return sections;
}

interface ParsedArticle {
  readonly title: string;
  readonly excerpt: string;
  readonly textContent: string;
  readonly content: string;
}

const EMPTY_ARTICLE: ParsedArticle = { title: "", excerpt: "", textContent: "", content: "" };

function parseArticle(doc: Document): ParsedArticle {
  try {
    const parsed = new Readability(doc.cloneNode(true) as Document).parse();
    if (!parsed) return EMPTY_ARTICLE;
    return {
      title: parsed.title ?? "",
      excerpt: parsed.excerpt ?? "",
      textContent: parsed.textContent ?? "",
      content: parsed.content ?? "",
    };
  } catch {
    return EMPTY_ARTICLE;
  }
}

function readMetaContent(doc: Document, selector: string): string {
  return doc.querySelector<HTMLMetaElement>(selector)?.content ?? "";
}

export function extractPageFromDocument(doc: Document, selection = ""): RawExtractedPage {
  const canonicalUrl = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? "";
  const metaDesc = readMetaContent(doc, 'meta[name="description"], meta[property="og:description"]');
  const ogTitle = readMetaContent(doc, 'meta[property="og:title"]');
  const article = parseArticle(doc);

  return {
    title: cleanText(article.title || doc.title || ogTitle).slice(0, 240),
    canonicalUrl,
    description: cleanText(metaDesc || article.excerpt).slice(0, 400),
    selectionText: cleanText(selection).slice(0, 4_000),
    contentPreview: cleanText(article.textContent).slice(0, 2_000),
    sections: article.content ? parseSectionsFromHtml(article.content) : [],
  };
}

export function extractCurrentPage(): RawExtractedPage {
  return extractPageFromDocument(document, String(globalThis.getSelection() ?? ""));
}
