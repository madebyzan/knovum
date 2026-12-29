import type { PublishThreadSegment } from "../../../../shared/contracts/generated/spaces/PublishThreadSegment";
import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength, type PlatformDestinationSpec } from "../destinations/destination-spec";

export interface ParsedGeneratedSocialPost {
  title: string;
  subtitle: string;
  digest: string;
  bodyMarkdown: string;
  threadTexts: string[];
  tags: string[];
}

function splitLongTokenByChars(token: string, budget: number, spec: PlatformDestinationSpec): string[] {
  const pieces: string[] = [];
  let slice = "";
  for (const ch of token) {
    const next = slice + ch;
    if (measurePlatformTextLength(next, spec) > budget && slice) {
      pieces.push(slice.trim());
      slice = ch;
    } else {
      slice = next;
    }
  }
  if (slice.trim()) pieces.push(slice.trim());
  return pieces;
}

function splitOversizedText(text: string, budget: number, spec: PlatformDestinationSpec): string[] {
  if (measurePlatformTextLength(text, spec) <= budget) return [text.trim()].filter(Boolean);
  const words = text.trim().split(/\s+/u).filter(Boolean);
  if (words.length <= 1) return splitLongTokenByChars(text, budget, spec);

  const pieces: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measurePlatformTextLength(candidate, spec) <= budget) {
      current = candidate;
      continue;
    }
    if (current) pieces.push(current);
    if (measurePlatformTextLength(word, spec) <= budget) {
      current = word;
    } else {
      const broken = splitLongTokenByChars(word, budget, spec);
      current = broken.pop() ?? "";
      pieces.push(...broken);
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

function expandParagraphsToSentences(
  paragraphs: readonly string[],
  budget: number,
  spec: PlatformDestinationSpec,
): string[] {
  const units: string[] = [];
  for (const para of paragraphs) {
    if (measurePlatformTextLength(para, spec) <= budget) {
      units.push(para);
    } else {
      for (const sentence of para.split(/(?<=[。！？.!?])\s*/u)) {
        const trimmed = sentence.trim();
        if (trimmed) units.push(trimmed);
      }
    }
  }
  return units;
}

function packUnitsIntoChunks(
  units: readonly string[],
  budget: number,
  spec: PlatformDestinationSpec,
): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const unit of units) {
    const candidate = current ? `${current}\n\n${unit}` : unit;
    if (measurePlatformTextLength(candidate, spec) <= budget) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    const pieces = splitOversizedText(unit, budget, spec);
    current = pieces.pop() ?? "";
    chunks.push(...pieces);
  }
  if (current) chunks.push(current);
  return chunks;
}

function packParagraphsWithBudget(
  paragraphs: readonly string[],
  budget: number,
  spec: PlatformDestinationSpec,
): string[] {
  return packUnitsIntoChunks(expandParagraphsToSentences(paragraphs, budget, spec), budget, spec);
}

function packWithNumberingReserve(
  paragraphs: readonly string[],
  maxChars: number,
  includeNumbering: boolean,
  spec: PlatformDestinationSpec,
): string[] {
  let reserve = includeNumbering ? 6 : 0;
  let chunks = packParagraphsWithBudget(paragraphs, Math.max(80, maxChars - reserve), spec);
  if (!includeNumbering || chunks.length <= 1) return chunks;
  for (let pass = 0; pass < 3; pass += 1) {
    const needed = String(chunks.length).length * 2 + 4;
    if (needed <= reserve) break;
    reserve = needed;
    chunks = packParagraphsWithBudget(paragraphs, Math.max(80, maxChars - reserve), spec);
  }
  return chunks;
}

export function splitIntoThreadSegments(
  rawText: string,
  options?: { maxWeightedChars?: number; includeNumbering?: boolean },
): PublishThreadSegment[] {
  const spec = getPlatformSpec("x");
  const includeNumbering = options?.includeNumbering ?? true;
  const maxChars = options?.maxWeightedChars ?? spec.maxBodyChars;

  const paragraphs = rawText
    .replace(/\r\n/gu, "\n")
    .split(/\n{2,}/u)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return [{ id: "seg-1", text: "", assetIds: [] }];

  const chunks = packWithNumberingReserve(paragraphs, maxChars, includeNumbering, spec);
  const total = chunks.length;
  return chunks.map((chunk, idx) => ({
    id: `seg-${idx + 1}`,
    text: includeNumbering && total > 1 ? `${chunk} (${idx + 1}/${total})` : chunk,
    assetIds: [],
  }));
}

type SectionKey = "TITLE" | "SUBTITLE" | "DIGEST" | "BODY" | "THREAD" | "TAGS";

const SECTION_HEADER_RE = /^===(TITLE|SUBTITLE|DIGEST|BODY|THREAD|TAGS)===[ \t]*$/gmu;
const HAS_SECTION_HEADER_RE = /^===(TITLE|SUBTITLE|DIGEST|BODY|THREAD|TAGS)===[ \t]*$/mu;

export function hasStructuredSectionHeader(rawOutput: string): boolean {
  return HAS_SECTION_HEADER_RE.test(rawOutput.replaceAll("\r\n", "\n"));
}

export function parseStructuredSocialPost(rawOutput: string): ParsedGeneratedSocialPost {
  const normalized = rawOutput.replaceAll("\r\n", "\n");
  const sections: Record<SectionKey, string> = {
    TITLE: "",
    SUBTITLE: "",
    DIGEST: "",
    BODY: "",
    THREAD: "",
    TAGS: "",
  };
  const matches = [...normalized.matchAll(SECTION_HEADER_RE)];
  if (matches.length === 0) {
    return {
      title: "",
      subtitle: "",
      digest: "",
      bodyMarkdown: normalized.trim(),
      threadTexts: [],
      tags: [],
    };
  }
  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i]!;
    const key = current[1] as SectionKey;
    const start = (current.index ?? 0) + current[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1]!.index ?? normalized.length) : normalized.length;
    sections[key] = normalized.slice(start, end).trim();
  }
  return {
    title: sections.TITLE,
    subtitle: sections.SUBTITLE,
    digest: sections.DIGEST,
    bodyMarkdown: sections.BODY,
    threadTexts: sections.THREAD
      ? sections.THREAD.split(/^---TWEET---[ \t]*$/gmu)
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    tags: sections.TAGS
      ? sections.TAGS.split(/[,，\n]/u)
          .map((t) => t.replace(/^#+/u, "").trim())
          .filter(Boolean)
          .slice(0, 30)
      : [],
  };
}
