import type { ReaderLocationSnapshot, ReaderViewState } from "../model/reading/reader-navigation-snapshot";
import {
  currentNavigationEntry,
  pushNavigationEntry,
  stepNavigationStack,
  updateCurrentEntryPane,
  updateCurrentEntryViewState,
  type ReaderNavigationStack,
} from "../model/reading/reader-navigation-stack";
import { createReferenceReaderActions } from "./reference-reader-actions";
import type { SpaceState } from "./session-state";
import {
  clampReferencePanelWidth,
  clampSourceReaderWidth,
  clampSplitReaderWidth,
  classifyReadableSource,
  toReadingTarget,
  type SourceReaderPane,
  type SourceReaderRequest,
} from "./source-reader-target";

const MAX_READING_HISTORY = 40;

export function createSourceReaderActions(state: SpaceState) {
  function findVisibleNode(nodeId: string) {
    return state.nodes.value.find((candidate) => candidate.id === nodeId && !candidate.hidden);
  }

  function resolvePane(nodeId: string, requested?: SourceReaderPane): SourceReaderPane | undefined {
    const node = findVisibleNode(nodeId);
    if (!node) return undefined;
    if (requested === "info") return "info";
    return classifyReadableSource(node.data) ? "read" : "info";
  }

  function primaryStack(): ReaderNavigationStack {
    return { entries: state.readingHistory.value, index: state.readingHistoryIndex.value };
  }

  function commitPrimaryStack(stack: ReaderNavigationStack) {
    state.readingHistory.value = stack.entries;
    state.readingHistoryIndex.value = stack.index;
  }

  function resolveRequestTitle(request: SourceReaderRequest): string | undefined {
    return request.nodeTitle ?? findVisibleNode(request.nodeId)?.data.title;
  }

  function buildSnapshot(request: SourceReaderRequest, pane: SourceReaderPane): ReaderLocationSnapshot {
    const quote = request.quote ?? request.locator?.quote?.exact;
    const nodeTitle = resolveRequestTitle(request);
    return {
      nodeId: request.nodeId,
      pane,
      ...(request.locator ? { locator: request.locator } : {}),
      ...(quote !== undefined ? { quote } : {}),
      ...(request.viewState ? { viewState: { ...request.viewState } } : {}),
      ...(request.citationState ? { citationState: request.citationState } : {}),
      ...(nodeTitle !== undefined ? { nodeTitle } : {}),
    };
  }

  const referenceActions = createReferenceReaderActions(state, {
    resolvePane,
    resolveRequestTitle,
    buildSnapshot,
    openPrimary: openSourceReader,
  });

  function reconcileReferenceAgainstPrimary(primaryNodeId: string) {
    state.referenceLoopCue.value = undefined;
    if (state.referenceTarget.value?.nodeId === primaryNodeId) referenceActions.closeReferencePanel();
  }

  function updatePrimaryViewState(viewState: ReaderViewState) {
    if (!state.readingTarget.value) return;
    commitPrimaryStack(updateCurrentEntryViewState(primaryStack(), viewState));
    state.readingTarget.value = { ...state.readingTarget.value, viewState: { ...viewState } };
  }

  function openSourceReader(request: SourceReaderRequest) {
    const pane = resolvePane(request.nodeId, request.pane);
    if (!pane) return;
    reconcileReferenceAgainstPrimary(request.nodeId);
    const snapshot = buildSnapshot(request, pane);
    const nextStack = pushNavigationEntry(primaryStack(), snapshot, MAX_READING_HISTORY);
    commitPrimaryStack(nextStack);
    state.readingTarget.value = toReadingTarget(
      currentNavigationEntry(nextStack) ?? snapshot,
      state.readingTarget.value?.nonce,
      request.autoplay ?? false,
    );
  }

  function setReadingPane(pane: SourceReaderPane) {
    const current = state.readingTarget.value;
    if (!current) return;
    const resolved = resolvePane(current.nodeId, pane);
    if (!resolved || resolved === current.pane) return;
    commitPrimaryStack(updateCurrentEntryPane(primaryStack(), resolved));
    state.readingTarget.value = { ...current, pane: resolved };
  }

  function stepReadingHistory(delta: -1 | 1) {
    const nextStack = stepNavigationStack(primaryStack(), delta);
    if (nextStack.index === state.readingHistoryIndex.value) return;
    const entry = currentNavigationEntry(nextStack);
    if (!entry) return;
    const pane = resolvePane(entry.nodeId, entry.pane);
    if (!pane) return;
    reconcileReferenceAgainstPrimary(entry.nodeId);
    commitPrimaryStack(nextStack);
    state.readingTarget.value = toReadingTarget(
      { ...entry, pane },
      state.readingTarget.value?.nonce,
      false,
    );
  }

  function closeSourceReader() {
    referenceActions.closeReferencePanel();
    state.readingTarget.value = undefined;
    state.readingHistory.value = [];
    state.readingHistoryIndex.value = -1;
    state.readerFocusMode.value = false;
  }

  function setReaderWidth(size: number) {
    const clamped = clampSourceReaderWidth(size);
    if (clamped !== undefined) state.readerWidth.value = clamped;
  }

  function setSplitReaderWidth(size: number) {
    const clamped = clampSplitReaderWidth(size);
    if (clamped !== undefined) state.splitReaderWidth.value = clamped;
  }

  function setReferenceWidth(size: number) {
    const clamped = clampReferencePanelWidth(size);
    if (clamped !== undefined) state.referenceWidth.value = clamped;
  }

  function toggleReaderFocusMode() {
    if (!state.readingTarget.value) return;
    state.readerFocusMode.value = !state.readerFocusMode.value;
  }

  return {
    openSourceReader,
    setReadingPane,
    stepReadingHistory,
    updatePrimaryViewState,
    ...referenceActions,
    closeSourceReader,
    setReaderWidth,
    setSplitReaderWidth,
    setReferenceWidth,
    toggleReaderFocusMode,
  };
}
