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
      deduped = cleaned
        .slice(trimmedTitle.length)
        .replace(/^[\s:：\-—|·•]+/u, "")
        .trim();
    }
  }
  return deduped ? truncateUtf16(deduped, MAX_EXCERPT_CHARACTERS) : undefined;
}

function resolveAudioFallbackText(data: Extract<SpaceNodePayload, { kind: "audio" }>): string | undefined {
  const knowledge = data.mediaKnowledge;
  if (knowledge?.insights?.summary) return knowledge.insights.summary;
  const firstSegment = knowledge?.transcript.segments[0];
  return firstSegment?.text || data.previewText;
}

function resolveDocumentFallbackText(data: SpaceNodePayload): string | undefined {
  if (data.kind === "note" || data.kind === "text") return data.plainText;
  if (data.kind === "markdown") return data.text;
  if (data.kind === "file") return data.previewText || data.extractedText;
  if (data.kind === "code") return data.previewText;
  if (data.kind === "object") return data.summary;
  return undefined;
}

function resolveFallbackText(data: SpaceNodePayload): string | undefined {
  if (data.kind === "website") return data.description || data.contentPreview;
  if (data.kind === "audio") return resolveAudioFallbackText(data);
  return resolveDocumentFallbackText(data);
}

export function resolveRelatedNodeExcerpt(
  data: SpaceNodePayload,
  snippet: string | undefined,
): string | undefined {
  const fallback = resolveFallbackText(data);
  if (data.kind === "code") return formatCodeExcerpt(snippet) ?? formatCodeExcerpt(fallback);
  return formatProseExcerpt(snippet, data.title) ?? formatProseExcerpt(fallback, data.title);
}
