import type { SpaceNodePayload } from "../model/nodes/node-payload";
import { truncateUtf16 } from "../model/text";

const MAX_EXCERPT_CHARACTERS = 160;

function stripMarkdownSyntax(input: string): string {
  return input
    .replace(/!\[([^\]]*)\]\([^)]+\)/gu, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
    .replace(/```[\s\S]*?```/gu, " ")
    .replace(/`([^`]+)`/gu, "$1")
    .replace(/(^|\s)#{1,6}\s+/gu, "$1")
    .replace(/(^|\s)[>*+-]\s+/gu, "$1")
    .replace(/[*_~]+/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function formatCodeExcerpt(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const lines = raw
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join("\n");
  return lines ? truncateUtf16(lines, MAX_EXCERPT_CHARACTERS) : undefined;
}

function formatProseExcerpt(raw: string | undefined, title: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = stripMarkdownSyntax(raw);
  if (!cleaned) return undefined;
  const trimmedTitle = title.trim();
  let deduped = cleaned;
  if (trimmedTitle.length > 0) {
    const lowerClean = cleaned.toLowerCase();
    const lowerTitle = trimmedTitle.toLowerCase();
    if (lowerClean === lowerTitle) return undefined;
    if (lowerClean.startsWith(lowerTitle)) {
      deduped = cleaned.slice(trimmedTitle.length).replace(/^[\s:：\-—|·•]+/u, "").trim();
    }
  }
  return deduped ? truncateUtf16(deduped, MAX_EXCERPT_CHARACTERS) : undefined;
}

function resolveFallbackText(data: SpaceNodePayload): string | undefined {
  switch (data.kind) {
    case "website":
      return data.description || data.contentPreview;
    case "audio":
      return (
        data.mediaKnowledge?.insights?.summary ||
        data.mediaKnowledge?.transcript.segments[0]?.text ||
        data.previewText
      );
    case "note":
    case "text":
      return data.plainText;
    case "markdown":
      return data.text;
    case "file":
      return data.previewText || data.extractedText;
    case "code":
      return data.previewText;
    case "object":
      return data.summary;
    default:
      return undefined;
  }
}

export function resolveRelatedNodeExcerpt(
  data: SpaceNodePayload,
  snippet: string | undefined,
): string | undefined {
  const fallback = resolveFallbackText(data);
  if (data.kind === "code") return formatCodeExcerpt(snippet) ?? formatCodeExcerpt(fallback);
  return formatProseExcerpt(snippet, data.title) ?? formatProseExcerpt(fallback, data.title);
}
