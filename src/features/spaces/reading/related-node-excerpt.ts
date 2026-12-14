import type { SpaceNodePayload } from "../model/nodes/node-payload";
import { truncateUtf16 } from "../model/text";

const MAX_EXCERPT_CHARACTERS = 160;

/** Rejects raw JSON arrays/objects (such as indexed tag arrays `["a","b"]`) from prose snippets. */
function isSerializedMetadataArtifact(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (
    (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
    (trimmed.startsWith("{") && trimmed.endsWith("}"))
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed) || (typeof parsed === "object" && parsed !== null)) {
        return true;
      }
    } catch {
      // Not valid JSON; treat as regular prose.
    }
  }
  return false;
}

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
  if (!raw || isSerializedMetadataArtifact(raw)) return undefined;
  const cleaned = stripMarkdownSyntax(raw);
  if (!cleaned || isSerializedMetadataArtifact(cleaned)) return undefined;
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

function resolveAudioFallbackText(payload: Extract<SpaceNodePayload, { kind: "audio" }>): string | undefined {
  const knowledge = payload.mediaKnowledge;
  if (knowledge?.insights?.summary) return knowledge.insights.summary;
  const firstSegment = knowledge?.transcript.segments[0];
  return firstSegment?.text || payload.previewText;
}

function resolveDocumentFallbackText(payload: SpaceNodePayload): string | undefined {
  if (payload.kind === "note" || payload.kind === "text") return payload.plainText;
  if (payload.kind === "markdown") return payload.text;
  if (payload.kind === "file") return payload.previewText || payload.extractedText;
  if (payload.kind === "code") return payload.previewText;
  if (payload.kind === "object") return payload.summary;
  return undefined;
}

function resolveFallbackText(payload: SpaceNodePayload): string | undefined {
  if (payload.kind === "website") return payload.description || payload.contentPreview;
  if (payload.kind === "audio") return resolveAudioFallbackText(payload);
  return resolveDocumentFallbackText(payload);
}

export function resolveRelatedNodeExcerpt(
  payload: SpaceNodePayload,
  snippet: string | undefined,
): string | undefined {
  const fallback = resolveFallbackText(payload);
  if (payload.kind === "code") return formatCodeExcerpt(snippet) ?? formatCodeExcerpt(fallback);
  return formatProseExcerpt(snippet, payload.title) ?? formatProseExcerpt(fallback, payload.title);
}
