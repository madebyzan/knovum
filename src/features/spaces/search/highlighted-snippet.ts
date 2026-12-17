import { stripCitationMarkers } from "../model/knowledge/citation-markers";

export interface SanitizeSearchTextOptions {
  readonly preserveNewlines?: boolean;
}

const MARKDOWN_IMAGE_PATTERN = /!\[([^\]]*)\]\([^)]*\)/g;
const MARKDOWN_LINK_PATTERN = /\[([^\]]+)\]\([^)]*\)/g;
const RAW_ASSET_URL_PATTERN = /\basset:\/\/\S+/g;
const TABLE_SEPARATOR_PATTERN = /(?:^|\|)\s*:?-{3,}:?\s*(?=\||$)/g;
const HEADING_PREFIX_PATTERN = /(^|\n|\s)#{1,6}\s+/g;

export function sanitizeSearchText(raw: string, options: SanitizeSearchTextOptions = {}): string {
  const cleaned = stripCitationMarkers(raw)
    .replace(MARKDOWN_IMAGE_PATTERN, (_, alt: string) => alt.trim())
    .replace(MARKDOWN_LINK_PATTERN, (_, label: string) => label.trim())
    .replace(RAW_ASSET_URL_PATTERN, "")
    .replace(TABLE_SEPARATOR_PATTERN, " ")
    .replace(HEADING_PREFIX_PATTERN, "$1")
    .replace(/\|(?:\s*\|)+/g, " · ")
    .replace(/^\s*\|\s*|\s*\|\s*$/gm, "")
    .replace(/\s*\|\s*/g, " · ");

  if (options.preserveNewlines) {
    return cleaned
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  return cleaned.replace(/\s+/g, " ").trim();
}

export function highlightedSnippet(value: string) {
  const parts: Array<{ text: string; match: boolean }> = [];
  let rest = sanitizeSearchText(value);
  while (rest) {
    const start = rest.indexOf("‹");
    if (start < 0) {
      parts.push({ text: rest, match: false });
      break;
    }
    if (start > 0) parts.push({ text: rest.slice(0, start), match: false });
    const end = rest.indexOf("›", start + 1);
    if (end < 0) {
      parts.push({ text: rest.slice(start + 1), match: true });
      break;
    }
    parts.push({ text: rest.slice(start + 1, end), match: true });
    rest = rest.slice(end + 1);
  }
  return parts;
}
