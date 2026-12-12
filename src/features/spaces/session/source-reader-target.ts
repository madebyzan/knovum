import { clamp } from "es-toolkit";
import type { Ref } from "vue";

import { classifyFilePresentation, fileExtension, usesDocumentPreview } from "../assets/file-presentation";
import { groundedCitationNavigationTarget } from "../model/knowledge/grounded-citation";
import { currentSourceRevision } from "../model/knowledge/provenance";
import type { KnowledgeLocation, KnowledgeLocator } from "../model/knowledge/schema/chunk";
import type { GroundedCitation } from "../model/knowledge/schema/grounded-citation";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceNodePayload } from "../model/nodes/node-payload";
import {
  cloneReaderLocationSnapshot,
  type ReaderCitationState,
  type ReaderLocationSnapshot,
  type ReaderViewState,
  type SavedReaderSnapshot,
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
  | "note";

export type SourceReaderPane = "read" | "info";
export type SourceReaderHost = "canvas" | "document";

export const SOURCE_READER_WIDTH_DEFAULT = 44;
export const SOURCE_READER_WIDTH_MIN = 25;
export const SOURCE_READER_WIDTH_MAX = 68;

export const SOURCE_READER_SPLIT_WIDTH_DEFAULT = 76;
export const SOURCE_READER_SPLIT_WIDTH_MIN = 56;
export const SOURCE_READER_SPLIT_WIDTH_MAX = 84;

export const REFERENCE_PANEL_WIDTH_DEFAULT = 48;
export const REFERENCE_PANEL_WIDTH_MIN = 32;
export const REFERENCE_PANEL_WIDTH_MAX = 64;
export const REFERENCE_SPLIT_MIN_WIDTH_PX = 620;

export function clampSourceReaderWidth(size: number): number | undefined {
  if (!Number.isFinite(size)) return undefined;
  return clamp(Math.round(size * 10) / 10, SOURCE_READER_WIDTH_MIN, SOURCE_READER_WIDTH_MAX);
}

export function clampSplitReaderWidth(size: number): number | undefined {
  if (!Number.isFinite(size)) return undefined;
  return clamp(Math.round(size * 10) / 10, SOURCE_READER_SPLIT_WIDTH_MIN, SOURCE_READER_SPLIT_WIDTH_MAX);
}

export function clampReferencePanelWidth(size: number): number | undefined {
  if (!Number.isFinite(size)) return undefined;
  return clamp(Math.round(size * 10) / 10, REFERENCE_PANEL_WIDTH_MIN, REFERENCE_PANEL_WIDTH_MAX);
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

export interface SavedSourceReaderState {
  readingTarget?: SavedReaderSnapshot | undefined;
  readerWidth?: number | undefined;
  splitReaderWidth?: number | undefined;
  referenceWidth?: number | undefined;
  readerFocusMode?: boolean | undefined;
}

export interface SourceReaderSession {
  readingTarget: SourceReadingTarget | undefined;
  readingHistory: readonly SourceReadingVisit[];
  readingHistoryIndex: number;
  referenceTarget: SourceReadingTarget | undefined;
  referenceHistory: readonly SourceReadingVisit[];
  referenceHistoryIndex: number;
  referenceLoopCue: ReferenceLoopCue | undefined;
  readerWidth: number;
  splitReaderWidth: number;
  referenceWidth: number;
  readerFocusMode: boolean;
}

export type SourceReaderRefs = { [K in keyof SourceReaderSession]: Ref<SourceReaderSession[K]> };

export function defaultSourceReaderSession(): SourceReaderSession {
  return {
    readingTarget: undefined,
    readingHistory: [],
    readingHistoryIndex: -1,
    referenceTarget: undefined,
    referenceHistory: [],
    referenceHistoryIndex: -1,
    referenceLoopCue: undefined,
    readerWidth: SOURCE_READER_WIDTH_DEFAULT,
    splitReaderWidth: SOURCE_READER_SPLIT_WIDTH_DEFAULT,
    referenceWidth: REFERENCE_PANEL_WIDTH_DEFAULT,
    readerFocusMode: false,
  };
}

function cloneTarget(target: SourceReadingTarget | undefined): SourceReadingTarget | undefined {
  if (!target) return undefined;
  return {
    ...target,
    ...(target.viewState ? { viewState: { ...target.viewState } } : {}),
  };
}

export function captureSourceReaderSession(source: SourceReaderRefs): SourceReaderSession {
  return {
    readingTarget: cloneTarget(source.readingTarget.value),
    readingHistory: source.readingHistory.value.map(cloneReaderLocationSnapshot),
    readingHistoryIndex: source.readingHistoryIndex.value,
    referenceTarget: cloneTarget(source.referenceTarget.value),
    referenceHistory: source.referenceHistory.value.map(cloneReaderLocationSnapshot),
    referenceHistoryIndex: source.referenceHistoryIndex.value,
    referenceLoopCue: source.referenceLoopCue.value ? { ...source.referenceLoopCue.value } : undefined,
    readerWidth: source.readerWidth.value,
    splitReaderWidth: source.splitReaderWidth.value,
    referenceWidth: source.referenceWidth.value,
    readerFocusMode: source.readerFocusMode.value,
  };
}

export function applySourceReaderSession(target: SourceReaderRefs, view: SourceReaderSession): void {
  target.readingTarget.value = cloneTarget(view.readingTarget);
  target.readingHistory.value = view.readingHistory.map(cloneReaderLocationSnapshot);
  target.readingHistoryIndex.value = view.readingHistoryIndex;
  target.referenceTarget.value = cloneTarget(view.referenceTarget);
  target.referenceHistory.value = view.referenceHistory.map(cloneReaderLocationSnapshot);
  target.referenceHistoryIndex.value = view.referenceHistoryIndex;
  target.referenceLoopCue.value = view.referenceLoopCue ? { ...view.referenceLoopCue } : undefined;
  target.readerWidth.value = view.readerWidth;
  target.splitReaderWidth.value = view.splitReaderWidth;
  target.referenceWidth.value = view.referenceWidth;
  target.readerFocusMode.value = Boolean(view.readingTarget && view.readerFocusMode);
}

export function restoreSavedReaderState(
  saved: SavedSourceReaderState,
  nodes: readonly SpaceCanvasNode[],
): SourceReaderSession {
  const readerWidth = saved.readerWidth ?? SOURCE_READER_WIDTH_DEFAULT;
  const splitReaderWidth = saved.splitReaderWidth ?? SOURCE_READER_SPLIT_WIDTH_DEFAULT;
  const referenceWidth = saved.referenceWidth ?? REFERENCE_PANEL_WIDTH_DEFAULT;
  const target = saved.readingTarget;
  const node = target
    ? nodes.find((candidate) => candidate.id === target.nodeId && !candidate.hidden)
    : undefined;
  if (!node || !target) {
    return { ...defaultSourceReaderSession(), readerWidth, splitReaderWidth, referenceWidth };
  }
  const pane: SourceReaderPane =
    target.pane === "info" || !classifyReadableSource(node.data) ? "info" : "read";
  const snapshot: SourceReadingVisit = {
    nodeId: node.id,
    pane,
    ...(target.locator ? { locator: target.locator } : {}),
    ...(target.quote !== undefined ? { quote: target.quote } : {}),
    ...(target.viewState ? { viewState: { ...target.viewState } } : {}),
  };
  return {
    ...defaultSourceReaderSession(),
    readingTarget: {
      ...snapshot,
      autoplay: false,
      nonce: 1,
    },
    readingHistory: [snapshot],
    readingHistoryIndex: 0,
    readerWidth,
    splitReaderWidth,
    referenceWidth,
    readerFocusMode: Boolean(saved.readerFocusMode),
  };
}

export function serializeSavedReaderState(
  view: Pick<
    SourceReaderSession,
    "readingTarget" | "readerWidth" | "splitReaderWidth" | "referenceWidth" | "readerFocusMode"
  >,
): SavedSourceReaderState {
  const entry: SavedSourceReaderState = {};
  if (view.readingTarget) {
    entry.readingTarget = {
      nodeId: view.readingTarget.nodeId,
      pane: view.readingTarget.pane,
      ...(view.readingTarget.locator ? { locator: view.readingTarget.locator } : {}),
      ...(view.readingTarget.quote !== undefined ? { quote: view.readingTarget.quote } : {}),
      ...(view.readingTarget.viewState ? { viewState: { ...view.readingTarget.viewState } } : {}),
    };
  }
  if (view.readerWidth !== SOURCE_READER_WIDTH_DEFAULT) entry.readerWidth = view.readerWidth;
  if (view.splitReaderWidth !== SOURCE_READER_SPLIT_WIDTH_DEFAULT) {
    entry.splitReaderWidth = view.splitReaderWidth;
  }
  if (view.referenceWidth !== REFERENCE_PANEL_WIDTH_DEFAULT) entry.referenceWidth = view.referenceWidth;
  if (view.readingTarget && view.readerFocusMode) entry.readerFocusMode = true;
  return entry;
}
