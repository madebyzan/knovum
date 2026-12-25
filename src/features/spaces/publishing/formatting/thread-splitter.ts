import type { PublishThreadSegment } from "../../../../shared/contracts/generated/spaces/PublishThreadSegment";
import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength, type PlatformDestinationSpec } from "../destinations/destination-spec";

export interface ParsedCardSlideDraft {
  id: string;
  heading: string;
  bullets: string[];
  footer: string;
}

export interface ParsedGeneratedSocialPost {
  title: string;
  subtitle: string;
  digest: string;
  bodyMarkdown: string;
  threadTexts: string[];
  cardSlides: ParsedCardSlideDraft[];
  tags: string[];
}

function splitOversizedText(text: string, budget: number, spec: PlatformDestinationSpec): string[] {
  const pieces: string[] = [];
  let slice = "";
  for (const ch of text) {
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

export function splitIntoThreadSegments(
  rawText: string,
  options?: { maxWeightedChars?: number; includeNumbering?: boolean },
): PublishThreadSegment[] {
  const spec = getPlatformSpec("x");
  const includeNumbering = options?.includeNumbering ?? true;
  const budget = Math.max(80, (options?.maxWeightedChars ?? spec.maxBodyChars) - (includeNumbering ? 6 : 0));

  const paragraphs = rawText
    .replace(/\r\n/gu, "\n")
    .split(/\n{2,}/u)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) {
    return [{ id: "seg-1", text: "", assetIds: [] }];
  }

  const units = expandParagraphsToSentences(paragraphs, budget, spec);
  const chunks = packUnitsIntoChunks(units, budget, spec);
  const total = chunks.length;
  return chunks.map((chunk, idx) => ({
    id: `seg-${idx + 1}`,
    text: includeNumbering && total > 1 ? `${chunk} (${idx + 1}/${total})` : chunk,
    assetIds: [],
  }));
}

type SectionKey = "TITLE" | "SUBTITLE" | "DIGEST" | "BODY" | "THREAD" | "CARDS" | "TAGS";

function parseCardsSection(raw: string): ParsedCardSlideDraft[] {
  if (!raw) return [];
  return raw
    .split(/^---CARD---$/gmu)
    .map((block, idx) => {
      const lines = block
        .split("\n")
        .map((line) => line.replace(/^[-*•]\s*/u, "").trim())
        .filter(Boolean);
      return {
        id: `card-${idx + 1}`,
        heading: lines[0] ?? `Slide ${idx + 1}`,
        bullets: lines.slice(1, 6),
        footer: "",
      };
    })
    .filter((slide) => slide.heading.length > 0);
}

export function parseStructuredSocialPost(rawOutput: string): ParsedGeneratedSocialPost {
  const sections: Record<SectionKey, string> = {
    TITLE: "",
    SUBTITLE: "",
    DIGEST: "",
    BODY: "",
    THREAD: "",
    CARDS: "",
    TAGS: "",
  };
  const matches = [...rawOutput.matchAll(/^===(TITLE|SUBTITLE|DIGEST|BODY|THREAD|CARDS|TAGS)===$/gmu)];
  if (matches.length === 0) {
    return {
      title: "",
      subtitle: "",
      digest: "",
      bodyMarkdown: rawOutput.trim(),
      threadTexts: [],
      cardSlides: [],
      tags: [],
    };
  }
  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i]!;
    const key = current[1] as SectionKey;
    const start = (current.index ?? 0) + current[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1]!.index ?? rawOutput.length) : rawOutput.length;
    sections[key] = rawOutput.slice(start, end).trim();
  }
  return {
    title: sections.TITLE,
    subtitle: sections.SUBTITLE,
    digest: sections.DIGEST,
    bodyMarkdown: sections.BODY,
    threadTexts: sections.THREAD
      ? sections.THREAD.split(/^---TWEET---$/gmu)
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    cardSlides: parseCardsSection(sections.CARDS),
    tags: sections.TAGS
      ? sections.TAGS.split(/[,，\n]/u)
          .map((t) => t.replace(/^#+/u, "").trim())
          .filter(Boolean)
          .slice(0, 15)
      : [],
  };
}
