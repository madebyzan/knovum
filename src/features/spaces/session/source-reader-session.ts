import type { Ref } from "vue";

import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import {
  cloneReaderLocationSnapshot,
  type SavedReaderSnapshot,
} from "../model/reading/reader-navigation-snapshot";
import {
  classifyReadableSource,
  REFERENCE_READER_WIDTH_DEFAULT_PERCENT,
  SOURCE_READER_SPLIT_WIDTH_DEFAULT,
  SOURCE_READER_WIDTH_DEFAULT,
  type ReferenceLoopCue,
  type SourceReaderPane,
  type SourceReadingTarget,
  type SourceReadingVisit,
} from "./source-reader-target";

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
    referenceWidth: REFERENCE_READER_WIDTH_DEFAULT_PERCENT,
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

function resolveSavedWidths(saved: SavedSourceReaderState) {
  return {
    readerWidth: saved.readerWidth ?? SOURCE_READER_WIDTH_DEFAULT,
    splitReaderWidth: saved.splitReaderWidth ?? SOURCE_READER_SPLIT_WIDTH_DEFAULT,
    referenceWidth: saved.referenceWidth ?? REFERENCE_READER_WIDTH_DEFAULT_PERCENT,
  };
}

function buildRestoredSnapshot(node: SpaceCanvasNode, target: SavedReaderSnapshot): SourceReadingVisit {
  const pane: SourceReaderPane =
    target.pane === "info" || !classifyReadableSource(node.data) ? "info" : "read";
  return {
    nodeId: node.id,
    pane,
    ...(target.locator ? { locator: target.locator } : {}),
    ...(target.quote !== undefined ? { quote: target.quote } : {}),
    ...(target.viewState ? { viewState: { ...target.viewState } } : {}),
  };
}

export function restoreSavedReaderState(
  saved: SavedSourceReaderState,
  nodes: readonly SpaceCanvasNode[],
): SourceReaderSession {
  const widths = resolveSavedWidths(saved);
  const target = saved.readingTarget;
  const node = target
    ? nodes.find((candidate) => candidate.id === target.nodeId && !candidate.hidden)
    : undefined;
  if (!node || !target) {
    return { ...defaultSourceReaderSession(), ...widths };
  }
  const snapshot = buildRestoredSnapshot(node, target);
  return {
    ...defaultSourceReaderSession(),
    readingTarget: { ...snapshot, autoplay: false, nonce: 1 },
    readingHistory: [snapshot],
    readingHistoryIndex: 0,
    ...widths,
    readerFocusMode: Boolean(saved.readerFocusMode),
  };
}

function serializeReadingTarget(target: SourceReadingTarget): SavedReaderSnapshot {
  return {
    nodeId: target.nodeId,
    pane: target.pane,
    ...(target.locator ? { locator: target.locator } : {}),
    ...(target.quote !== undefined ? { quote: target.quote } : {}),
    ...(target.viewState ? { viewState: { ...target.viewState } } : {}),
  };
}

export function serializeSavedReaderState(
  view: Pick<
    SourceReaderSession,
    "readingTarget" | "readerWidth" | "splitReaderWidth" | "referenceWidth" | "readerFocusMode"
  >,
): SavedSourceReaderState {
  const entry: SavedSourceReaderState = {};
  if (view.readingTarget) entry.readingTarget = serializeReadingTarget(view.readingTarget);
  if (view.readerWidth !== SOURCE_READER_WIDTH_DEFAULT) entry.readerWidth = view.readerWidth;
  if (view.splitReaderWidth !== SOURCE_READER_SPLIT_WIDTH_DEFAULT) {
    entry.splitReaderWidth = view.splitReaderWidth;
  }
  if (view.referenceWidth !== REFERENCE_READER_WIDTH_DEFAULT_PERCENT)
    entry.referenceWidth = view.referenceWidth;
  if (view.readingTarget && view.readerFocusMode) entry.readerFocusMode = true;
  return entry;
}
