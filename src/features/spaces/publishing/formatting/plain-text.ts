import type { PublishSourceCitation } from "../../../../shared/contracts/generated/spaces/PublishSourceCitation";
import { BARE_URL_RE, type PlatformContentCapabilities } from "../destinations/destination-spec";
import { convertLatexMathToUnicode } from "./latex-to-unicode";
import {
  CODE_SEGMENT_RE,
  DIAGRAM_CODE_LANGS,
  FENCED_CODE_SINGLE_RE,
  HORIZONTAL_RULE_RE,
  sanitizeKnovumMarkdownForPublish,
} from "./publish-markdown";

const BR_TAG_RE = /<br\s*\/?>/giu;
const INLINE_HTML_TAG_RE = /<\/?(?:u|sub|sup|span|div|p|mark|small|strong|em|b|i|a)\b[^>]*>/giu;
const MD_BACKSLASH_ESCAPE_RE = /\\([\\`*_{}[\]()#+\-.!~|>])/gu;
const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};
const HTML_ENTITY_RE = /&(?:amp|lt|gt|quot|#39|apos|nbsp);/giu;

export function decodeBasicHtmlEntities(text: string): string {
  return text.replace(HTML_ENTITY_RE, (entity) => HTML_ENTITIES[entity.toLowerCase()] ?? entity);
}

function normalizeMarkdownTableLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return line;
  if (/^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/u.test(trimmed)) return null;
  if (!/^\|.*\|$/u.test(trimmed)) return line;
  const cells = trimmed
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim())
    .filter(Boolean);
  return cells.length > 0 ? cells.join(" · ") : null;
}

function formatProsePlainText(prose: string, caps: PlatformContentCapabilities): string {
  const withMath = caps.math === "unicode" ? convertLatexMathToUnicode(prose) : prose;
  const withoutRules = caps.horizontalRules === "strip" ? withMath.replace(HORIZONTAL_RULE_RE, "") : withMath;
  const linkReplacement = caps.externalLinks === "strip_url" ? "$1" : "$1 ($2)";

  let lines = withoutRules
    .replace(/\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)/gu, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/gu, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/gu, linkReplacement)
    .replace(/^>\s*\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$/gimu, "")
    .replace(BR_TAG_RE, "\n")
    .replace(INLINE_HTML_TAG_RE, "")
    .split("\n")
    .map(normalizeMarkdownTableLine)
    .filter((line): line is string => line !== null)
    .join("\n");

  lines = decodeBasicHtmlEntities(lines)
    .replace(/^#{1,6}\s+|^>\s?/gmu, "")
    .replace(/^[ \t]*[-*+]\s+/gmu, caps.listBullet)
    .replace(/(\*\*|==|~~)(.*?)\1/gu, "$2")
    .replace(/(?<![A-Za-z0-9_])__(.*?)__(?![A-Za-z0-9_])/gu, "$1")
    .replace(/(?<!\*)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)/gu, "$1")
    .replace(/(?<![A-Za-z0-9_])_([^_\n]+)_(?![A-Za-z0-9_])/gu, "$1")
    .replace(MD_BACKSLASH_ESCAPE_RE, "$1");

  if (caps.externalLinks === "strip_url") {
    lines = lines.replace(BARE_URL_RE, (match) => {
      const trailing = /[.,;:!?)]+$/u.exec(match);
      return trailing ? trailing[0] : "";
    });
  }

  return lines;
}

function formatCodeSegment(segment: string, caps: PlatformContentCapabilities): string {
  if (segment.startsWith("```")) {
    const match = FENCED_CODE_SINGLE_RE.exec(segment);
    if (!match) return segment;
    const lang = (match[1] ?? "").trim().toLowerCase();
    if (caps.codeBlocks === "strip") return "";
    if (caps.diagrams === "rasterize" && DIAGRAM_CODE_LANGS.has(lang)) return "";
    return (match[2] ?? "").trimEnd();
  }
  // Inline code span: unwrap backticks verbatim without touching underscores or symbols.
  return segment.slice(1, -1);
}

const DEFAULT_PLAIN_CAPABILITIES: PlatformContentCapabilities = {
  math: "unicode",
  diagrams: "rasterize",
  callouts: "plain",
  codeBlocks: "keep",
  horizontalRules: "strip",
  externalLinks: "inline",
  listBullet: "• ",
};

export function markdownToCleanPlainText(
  markdown: string,
  citations: readonly PublishSourceCitation[] = [],
  capabilityOverrides?: Partial<PlatformContentCapabilities>,
): string {
  const caps: PlatformContentCapabilities = { ...DEFAULT_PLAIN_CAPABILITIES, ...capabilityOverrides };
  const sanitized = sanitizeKnovumMarkdownForPublish(markdown);
  let text = sanitized
    .split(CODE_SEGMENT_RE)
    .map((segment) =>
      segment.startsWith("`") ? formatCodeSegment(segment, caps) : formatProsePlainText(segment, caps),
    )
    .join("")
    .replace(/[ \t]+\n/gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();

  if (citations.length > 0 && caps.externalLinks !== "strip_url") {
    const refs = citations
      .map((cite, idx) =>
        cite.url ? `[${idx + 1}] ${cite.label}: ${cite.url}` : `[${idx + 1}] ${cite.label}`,
      )
      .join("\n");
    text = text ? `${text}\n\n${refs}` : refs;
  }
  return text;
}
