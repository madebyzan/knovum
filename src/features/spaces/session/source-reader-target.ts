import { clamp } from "es-toolkit";

import { classifyFilePresentation, fileExtension, usesDocumentPreview } from "../assets/file-presentation";
import { groundedCitationNavigationTarget } from "../model/knowledge/grounded-citation";
import { currentSourceRevision } from "../model/knowledge/provenance";
import type { KnowledgeLocation, KnowledgeLocator } from "../model/knowledge/schema/chunk";
import type { GroundedCitation } from "../model/knowledge/schema/grounded-citation";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceNodePayload } from "../model/nodes/node-payload";
import type {
  ReaderCitationState,
  ReaderLocationSnapshot,
  ReaderViewState,
} from "../model/reading/reader-navigation-snapshot";
import { truncateUtf16 } from "../model/text";

export type SourceReaderKind =
  | "pdf"
  | "word"
  | "slides"
  | "website"
  | "media"
  | "image"
  | "document"
  | "code"
  | "markdown"
  | "note"
  | "object";

export type SourceReaderPane = "read" | "info";
export type SourceReaderHost = "canvas" | "document";

export const SOURCE_READER_WIDTH_DEFAULT = 44;
export const SOURCE_READER_WIDTH_MIN = 25;
export const SOURCE_READER_WIDTH_MAX = 68;

export const SOURCE_READER_SPLIT_WIDTH_DEFAULT = 76;
export const SOURCE_READER_SPLIT_WIDTH_MIN = 56;
export const SOURCE_READER_SPLIT_WIDTH_MAX = 84;

export const REFERENCE_READER_WIDTH_DEFAULT_PERCENT = 48;
export const REFERENCE_READER_WIDTH_MIN_PERCENT = 32;
export const REFERENCE_READER_WIDTH_MAX_PERCENT = 64;
export const REFERENCE_SPLIT_MIN_WIDTH_PX = 620;

export function clampSourceReaderWidth(widthPx: number): number | undefined {
  if (!Number.isFinite(widthPx)) return undefined;
  return clamp(Math.round(widthPx * 10) / 10, SOURCE_READER_WIDTH_MIN, SOURCE_READER_WIDTH_MAX);
}

export function clampSplitReaderWidth(widthPx: number): number | undefined {
  if (!Number.isFinite(widthPx)) return undefined;
  return clamp(Math.round(widthPx * 10) / 10, SOURCE_READER_SPLIT_WIDTH_MIN, SOURCE_READER_SPLIT_WIDTH_MAX);
}

export function clampReferenceReaderWidth(widthPct: number): number | undefined {
  if (!Number.isFinite(widthPct)) return undefined;
  return clamp(
    Math.round(widthPct * 10) / 10,
    REFERENCE_READER_WIDTH_MIN_PERCENT,
    REFERENCE_READER_WIDTH_MAX_PERCENT,
  );
}

export interface SourceReadingTarget {
  nodeId: string;
  pane: SourceReaderPane;
  locator?: KnowledgeLocator | undefined;
  quote?: string | undefined;
  viewState?: ReaderViewState | undefined;
  citationState?: ReaderCitationState | undefined;
  nodeTitle?: string | undefined;
  autoplay?: boolean | undefined;
  nonce: number;
}

export interface SourceReaderRequest {
  nodeId: string;
  pane?: SourceReaderPane | undefined;
  locator?: KnowledgeLocator | undefined;
  quote?: string | undefined;
  viewState?: ReaderViewState | undefined;
  citationState?: ReaderCitationState | undefined;
  nodeTitle?: string | undefined;
  autoplay?: boolean | undefined;
}

export interface ReferenceLoopCue {
  nodeId: string;
  nodeTitle?: string | undefined;
  locator?: KnowledgeLocator | undefined;
  quote?: string | undefined;
  nonce: number;
}

export type SourceReadingVisit = ReaderLocationSnapshot;

/** One nonce rule for every reader request: monotonic, so two actions in one millisecond still differ. */
export function nextReaderNonce(previous: number | undefined): number {
  return Math.max(Date.now(), (previous ?? 0) + 1);
}

export function toReadingTarget(
  snapshot: ReaderLocationSnapshot,
  previousNonce: number | undefined,
  autoplay = false,
): SourceReadingTarget {
  return {
    nodeId: snapshot.nodeId,
    pane: snapshot.pane,
    ...(snapshot.locator ? { locator: snapshot.locator } : {}),
    ...(snapshot.quote !== undefined ? { quote: snapshot.quote } : {}),
    ...(snapshot.viewState ? { viewState: { ...snapshot.viewState } } : {}),
    ...(snapshot.citationState ? { citationState: snapshot.citationState } : {}),
    ...(snapshot.nodeTitle !== undefined ? { nodeTitle: snapshot.nodeTitle } : {}),
    autoplay,
    nonce: nextReaderNonce(previousNonce),
  };
}

function hasExtractedFileText(payload: Extract<SpaceNodePayload, { kind: "file" }>): boolean {
  return Boolean(payload.extractedText?.trim() || payload.previewText?.trim());
}

function classifyFileSource(
  payload: Extract<SpaceNodePayload, { kind: "file" }>,
): SourceReaderKind | undefined {
  if (payload.entries?.length) return undefined;
  const presentation = classifyFilePresentation(payload.fileName);
  if (presentation === "pdf") return "pdf";
  if (presentation === "presentation") return "slides";
  if (fileExtension(payload.fileName) === "docx" && payload.assetPath) return "word";
  return usesDocumentPreview(presentation) || presentation === "tabular-data" || hasExtractedFileText(payload)
    ? "document"
    : undefined;
}

function isMediaSourceReady(payload: Extract<SpaceNodePayload, { kind: "video" | "audio" }>): boolean {
  return !payload.processingState || Boolean(payload.sourceRevision);
}

const DIRECT_READER_KINDS: Partial<Record<SpaceNodePayload["kind"], SourceReaderKind>> = {
  website: "website",
  code: "code",
  markdown: "markdown",
  note: "note",
  object: "object",
};

export function classifyReadableSource(payload: SpaceNodePayload): SourceReaderKind | undefined {
  if (payload.kind === "file") return classifyFileSource(payload);
  if (payload.kind === "video" || payload.kind === "audio") {
    return isMediaSourceReady(payload) ? "media" : undefined;
  }
  if (payload.kind === "image") return payload.assetPath ? "image" : undefined;
  return DIRECT_READER_KINDS[payload.kind];
}

export function isReadableSourceNode(node?: SpaceCanvasNode): boolean {
  return Boolean(node && classifyReadableSource(node.data) !== undefined);
}

export function buildSourceReaderLocator(
  payload: SpaceNodePayload,
  location: KnowledgeLocation,
  quoteText?: string,
): KnowledgeLocator {
  const exact = quoteText?.trim() ? truncateUtf16(quoteText.trim(), 64_000) : undefined;
  return {
    sourceRevision: currentSourceRevision(payload) ?? "node1:current",
    location,
    ...(exact ? { quote: { exact } } : {}),
  };
}

function defaultMediaLocation(payload: SpaceNodePayload): KnowledgeLocation {
  const durationSeconds =
    payload.kind === "video" || payload.kind === "audio" ? (payload.durationSeconds ?? 1) : 1;
  return { kind: "media", startMs: 0, endMs: Math.max(1_000, durationSeconds * 1_000) };
}

const STATIC_DEFAULT_LOCATIONS: Partial<Record<SourceReaderKind, KnowledgeLocation>> = {
  word: { kind: "word", section: 0, element: 0, headingPath: [] },
  slides: { kind: "slides", slide: 1 },
  website: { kind: "website" },
  code: { kind: "code", lineStart: 1, lineEnd: 1 },
  markdown: { kind: "markdown" },
  note: { kind: "note" },
};

export function defaultSourceLocation(payload: SpaceNodePayload, fallbackPage = 1): KnowledgeLocation {
  const kind = classifyReadableSource(payload);
  if (kind === "pdf") return { kind: "pdf", page: Math.max(1, fallbackPage) };
  if (kind === "media") return defaultMediaLocation(payload);
  return (kind ? STATIC_DEFAULT_LOCATIONS[kind] : undefined) ?? { kind: "node" };
}

export function buildDefaultSourceReaderRequest(node: SpaceCanvasNode): SourceReaderRequest {
  return {
    nodeId: node.id,
    nodeTitle: node.data.title,
    locator: buildSourceReaderLocator(node.data, defaultSourceLocation(node.data)),
    pane: "read",
  };
}

export function buildCitationReaderRequest(citation: GroundedCitation): SourceReaderRequest | undefined {
  const resolved = groundedCitationNavigationTarget(citation);
  if (!resolved) return undefined;
  return {
    nodeId: resolved.target.nodeId,
    nodeTitle: resolved.target.nodeTitle,
    locator: resolved.target.locator,
    quote: resolved.target.text ?? resolved.target.locator.quote?.exact,
    citationState: resolved.citationState,
    pane: "read",
  };
}
