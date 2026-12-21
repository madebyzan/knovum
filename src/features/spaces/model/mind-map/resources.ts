import {
  isDirectiveCloseLine,
  parseDirectiveOpenLine,
} from "../../../../shared/rich-content/markdown/directives";
import { parseImageGroupCaption } from "../../../../shared/rich-content/markdown/image-group-layout";
import {
  classifyMarkdownMediaUrl,
  extractMediaDisplayLabel,
  isAudioMediaUrl,
  isVideoMediaUrl,
} from "../../../../shared/rich-content/markdown/media";

export type MindMapMediaKind =
  | "image"
  | "gallery"
  | "video"
  | "audio"
  | "file"
  | "pending-image"
  | "pending-video";
export type MindMapRichResourceKind = "mermaid" | "table" | "code" | "math" | "callout" | "toggle" | "notes";

export interface MindMapPromotedMedia {
  readonly kind: MindMapMediaKind;
  readonly url: string;
  readonly label: string;
  readonly rawMarkdown: string;
  readonly galleryCount?: number | undefined;
}

export interface MindMapBranchResourceSummary {
  readonly media: readonly MindMapPromotedMedia[];
  readonly richBlocks: readonly MindMapRichResourceKind[];
  readonly hasProse: boolean;
}

const FENCE_OPEN_RE = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*([^\s`~]*)/u;
const DETAILS_OPEN_RE = /^[ \t]*<details(?:\s+open)?[ \t]*>/iu;
const DETAILS_CLOSE_RE = /^[ \t]*<\/details>[ \t]*$/iu;
const CALLOUT_LINE_RE = /^[ \t]*>[ \t]*\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s|$)/iu;
const TABLE_SEP_RE = /^[ \t]*\|?(?:[ \t]*:?-{3,}:?[ \t]*\|)+[ \t]*:?-{3,}:?[ \t]*\|?[ \t]*$/u;
const STANDALONE_IMAGE_RE = /^[ \t]*!\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)[ \t]*$/u;
const STANDALONE_HTML_IMG_RE = /^[ \t]*<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*\/?>[ \t]*$/iu;
const HTML_ALT_ATTR_RE = /\balt=["']([^"']*)["']/iu;
const STANDALONE_LINK_RE = /^[ \t]*\[([^\]]+)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)[ \t]*$/u;
const INLINE_IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/gu;
const ATTACHMENT_EXT_RE = /\.(?:pdf|docx?|pptx?|xlsx?|csv|zip|epub)$/iu;
const MAX_INDIVIDUAL_CONSECUTIVE_IMAGES = 3;

interface ScanState {
  readonly media: MindMapPromotedMedia[];
  readonly richSet: Set<MindMapRichResourceKind>;
  readonly imageRun: Array<{ readonly alt: string; readonly url: string; readonly rawLine: string }>;
  hasProse: boolean;
}

function parseStandaloneImageLine(line: string): { readonly alt: string; readonly url: string } | null {
  const mdMatch = STANDALONE_IMAGE_RE.exec(line);
  if (mdMatch?.[2]) return { alt: mdMatch[1] ?? "", url: mdMatch[2].trim() };
  const htmlMatch = STANDALONE_HTML_IMG_RE.exec(line);
  if (htmlMatch?.[1]) return { alt: HTML_ALT_ATTR_RE.exec(line)?.[1] ?? "", url: htmlMatch[1].trim() };
  return null;
}

function findNestedClose(
  lines: readonly string[],
  startIndex: number,
  isOpen: (line: string) => boolean,
  isClose: (line: string) => boolean,
): number {
  let depth = 1;
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    if (isOpen(lines[i]!)) depth += 1;
    else if (isClose(lines[i]!)) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findFenceClose(lines: readonly string[], startIndex: number, char: string, len: number): number {
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    const trimmed = lines[i]!.trim();
    if (trimmed.length >= len && [...trimmed].every((ch) => ch === char)) return i;
  }
  return lines.length - 1;
}

function makeGalleryItem(
  first: { readonly alt: string; readonly url: string },
  count: number,
  rawMarkdown: string,
): MindMapPromotedMedia {
  const title = parseImageGroupCaption(first.alt).title || extractMediaDisplayLabel("", first.url);
  return { kind: "gallery", url: first.url, label: title, rawMarkdown, galleryCount: count };
}

function makeMediaItem(url: string, alt: string, rawMarkdown: string): MindMapPromotedMedia {
  return { kind: classifyMarkdownMediaUrl(url), url, label: extractMediaDisplayLabel(alt, url), rawMarkdown };
}

function pushDirectiveMedia(
  name: string,
  blockLines: readonly string[],
  media: MindMapPromotedMedia[],
): boolean {
  const images = blockLines
    .slice(1, -1)
    .flatMap((line) =>
      [...line.matchAll(INLINE_IMAGE_RE)]
        .filter((m) => m[2])
        .map((m) => ({ alt: m[1] ?? "", url: m[2]!.trim() })),
    );
  if (!images.length) return false;
  const first = images[0]!;
  const raw = blockLines.join("\n").trim();
  media.push(
    name === "gallery" && images.length > 1
      ? makeGalleryItem(first, images.length, raw)
      : makeMediaItem(first.url, first.alt, raw),
  );
  return true;
}

function flushPendingImages(state: ScanState): void {
  if (!state.imageRun.length) return;
  if (state.imageRun.length <= MAX_INDIVIDUAL_CONSECUTIVE_IMAGES) {
    for (const item of state.imageRun)
      state.media.push(makeMediaItem(item.url, item.alt, item.rawLine.trim()));
  } else {
    state.media.push(
      makeGalleryItem(
        state.imageRun[0]!,
        state.imageRun.length,
        state.imageRun.map((i) => i.rawLine.trim()).join("\n\n"),
      ),
    );
  }
  state.imageRun.length = 0;
}

function parseStandaloneMediaLink(line: string): MindMapPromotedMedia | null {
  const match = STANDALONE_LINK_RE.exec(line);
  if (!match?.[1] || !match[2]) return null;
  const label = match[1].trim();
  const url = match[2].trim();
  if (isVideoMediaUrl(url)) return { kind: "video", url, label, rawMarkdown: `![${label}](${url})` };
  if (isAudioMediaUrl(url)) return { kind: "audio", url, label, rawMarkdown: `![${label}](${url})` };
  if (ATTACHMENT_EXT_RE.test((url.split(/[?#]/u)[0] ?? url).trim())) {
    return { kind: "file", url, label, rawMarkdown: line.trim() };
  }
  return null;
}

function scanDirectiveOrFence(lines: readonly string[], index: number, state: ScanState): number | null {
  const line = lines[index]!;
  const fenceMatch = FENCE_OPEN_RE.exec(line);
  if (fenceMatch?.[1]) {
    flushPendingImages(state);
    state.richSet.add((fenceMatch[2] ?? "").toLowerCase() === "mermaid" ? "mermaid" : "code");
    return findFenceClose(lines, index, fenceMatch[1][0]!, fenceMatch[1].length) + 1;
  }
  const open = parseDirectiveOpenLine(line);
  if (open && (open.name === "gallery" || open.name === "split")) {
    const closeIdx = findNestedClose(
      lines,
      index,
      (candidate) => Boolean(parseDirectiveOpenLine(candidate)),
      (candidate) => isDirectiveCloseLine(candidate, open.fenceLength),
    );
    if (closeIdx !== -1) {
      flushPendingImages(state);
      if (!pushDirectiveMedia(open.name, lines.slice(index, closeIdx + 1), state.media))
        state.hasProse = true;
      return closeIdx + 1;
    }
  }
  return null;
}

function skipMathBlock(lines: readonly string[], index: number): number {
  const rest = lines[index]!.trim().slice(2).trim();
  if (rest.endsWith("$$") && rest.length > 2) return index + 1;
  const closeIdx = lines.findIndex((line, idx) => idx > index && line.trim() === "$$");
  return (closeIdx === -1 ? index : closeIdx) + 1;
}

function skipTableBlock(lines: readonly string[], index: number): number {
  let next = index + 2;
  while (next < lines.length && lines[next]!.trim().includes("|")) next += 1;
  return next;
}

function recordRichBlock(state: ScanState, kind: MindMapRichResourceKind, nextIndex: number): number {
  flushPendingImages(state);
  state.richSet.add(kind);
  return nextIndex;
}

function scanStructuredBlock(lines: readonly string[], index: number, state: ScanState): number | null {
  const line = lines[index]!;
  const trimmed = line.trim();
  if (trimmed.startsWith("$$")) return recordRichBlock(state, "math", skipMathBlock(lines, index));
  if (DETAILS_OPEN_RE.test(line)) {
    const closeIdx = findNestedClose(
      lines,
      index,
      (l) => DETAILS_OPEN_RE.test(l),
      (l) => DETAILS_CLOSE_RE.test(l),
    );
    return recordRichBlock(state, "toggle", (closeIdx === -1 ? lines.length - 1 : closeIdx) + 1);
  }
  if (CALLOUT_LINE_RE.test(line)) return recordRichBlock(state, "callout", index + 1);
  if (trimmed.includes("|") && index + 1 < lines.length && TABLE_SEP_RE.test(lines[index + 1]!)) {
    return recordRichBlock(state, "table", skipTableBlock(lines, index));
  }
  return null;
}

function scanMediaOrProseLine(line: string, state: ScanState): void {
  const img = parseStandaloneImageLine(line);
  if (img) {
    if (classifyMarkdownMediaUrl(img.url) === "image") {
      state.imageRun.push({ alt: img.alt, url: img.url, rawLine: line });
      return;
    }
    flushPendingImages(state);
    state.media.push(makeMediaItem(img.url, img.alt, line.trim()));
    return;
  }
  flushPendingImages(state);
  const linkMedia = parseStandaloneMediaLink(line);
  if (linkMedia) state.media.push(linkMedia);
  else state.hasProse = true;
}

/**
 * Inspects a branch's direct Markdown body (excluding child headings/list items) to extract
 * visual/playable media assets for branch promotion and structured-block badges for canvas cues.
 */
export function extractBranchResources(directMarkdown: string): MindMapBranchResourceSummary {
  const state: ScanState = { media: [], richSet: new Set(), imageRun: [], hasProse: false };
  if (!directMarkdown.trim()) return { media: [], richBlocks: [], hasProse: false };

  const lines = directMarkdown.split(/\r?\n/u);
  let i = 0;
  while (i < lines.length) {
    if (!lines[i]!.trim()) {
      i += 1;
      continue;
    }
    const next = scanDirectiveOrFence(lines, i, state) ?? scanStructuredBlock(lines, i, state);
    if (next !== null) i = next;
    else {
      scanMediaOrProseLine(lines[i]!, state);
      i += 1;
    }
  }
  flushPendingImages(state);
  if (state.hasProse && state.richSet.size === 0) state.richSet.add("notes");
  return { media: state.media, richBlocks: [...state.richSet], hasProse: state.hasProse };
}
