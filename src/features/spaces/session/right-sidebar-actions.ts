import type { CanvasBackgroundPattern } from "../../../shared/contracts/generated/core/CanvasBackgroundPattern";
import type { ConversationScope } from "../model/conversations/conversation-scope";
import type { KnowledgePeekTarget } from "../model/knowledge/knowledge-peek-target";
import type { ReaderLocationSnapshot, ReaderViewState } from "../model/reading/reader-navigation-snapshot";
import {
  currentNavigationEntry,
  jumpNavigationStack,
  pushNavigationEntry,
  stepNavigationStack,
  updateCurrentEntryPane,
  updateCurrentEntryViewState,
  type ReaderNavigationStack,
} from "../model/reading/reader-navigation-stack";
import type { SpacePlacement } from "./canvas/navigation-requests";
import type { SpaceState } from "./session-state";
import {
  clampReferencePanelWidth,
  clampSourceReaderWidth,
  clampSplitReaderWidth,
  classifyReadableSource,
  type SourceReaderPane,
  type SourceReaderRequest,
  type SourceReadingTarget,
} from "./source-reader-target";

const MAX_READING_HISTORY = 40;

/** One nonce rule for every reader request: monotonic, so two actions in one millisecond still differ. */
function nextNonce(previous: number | undefined): number {
  return Math.max(Date.now(), (previous ?? 0) + 1);
}

export interface AskSidebarOptions {
  restart?: boolean;
  nodeIds?: string[];
  quote?: string;
}

export interface OpenSourceOptions {
  reveal?: boolean;
}

export interface OpenReferenceOptions {
  /** Starts a fresh reference chain when triggered from Primary Reader rather than from inside the Reference Panel. */
  resetStack?: boolean;
}

function toReadingTarget(
  snapshot: ReaderLocationSnapshot,
  previousNonce: number | undefined,
  autoplay: boolean,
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
    nonce: nextNonce(previousNonce),
  };
}

export function createRightSidebarActions(
  state: SpaceState,
  placement: SpacePlacement,
  openDocumentEditor: (nodeId: string) => Promise<void>,
) {
  function requestAsk(scope: ConversationScope, options: AskSidebarOptions = {}) {
    if (!state.workbench.value.rightSidebar) throw new Error("Canvas context is unavailable");
    state.askScopeRequest.value = {
      scope,
      restart: options.restart ?? false,
      nodeIds: options.nodeIds ?? [],
      ...(options.quote ? { quote: options.quote } : {}),
      nonce: ++state.askScopeNonce.value,
    };
  }

  function clearAskScopeRequest() {
    state.askScopeRequest.value = undefined;
  }

  function resolvePane(nodeId: string, requested?: SourceReaderPane): SourceReaderPane | undefined {
    const node = state.nodes.value.find((candidate) => candidate.id === nodeId && !candidate.hidden);
    if (!node) return undefined;
    const readable = Boolean(classifyReadableSource(node.data));
    if (requested === "info") return "info";
    return readable ? "read" : "info";
  }

  function primaryStack(): ReaderNavigationStack {
    return { entries: state.readingHistory.value, index: state.readingHistoryIndex.value };
  }

  function commitPrimaryStack(stack: ReaderNavigationStack) {
    state.readingHistory.value = stack.entries;
    state.readingHistoryIndex.value = stack.index;
  }

  function referenceStack(): ReaderNavigationStack {
    return { entries: state.referenceHistory.value, index: state.referenceHistoryIndex.value };
  }

  function commitReferenceStack(stack: ReaderNavigationStack) {
    state.referenceHistory.value = stack.entries;
    state.referenceHistoryIndex.value = stack.index;
  }

  function buildSnapshot(request: SourceReaderRequest, pane: SourceReaderPane): ReaderLocationSnapshot {
    const node = state.nodes.value.find((candidate) => candidate.id === request.nodeId && !candidate.hidden);
    const quote = request.quote ?? request.locator?.quote?.exact;
    return {
      nodeId: request.nodeId,
      pane,
      ...(request.locator ? { locator: request.locator } : {}),
      ...(quote !== undefined ? { quote } : {}),
      ...(request.viewState ? { viewState: { ...request.viewState } } : {}),
      ...(request.citationState ? { citationState: request.citationState } : {}),
      ...(request.nodeTitle !== undefined
        ? { nodeTitle: request.nodeTitle }
        : node
          ? { nodeTitle: node.data.title }
          : {}),
    };
  }

  function reconcileReferenceAgainstPrimary(primaryNodeId: string) {
    state.referenceLoopCue.value = undefined;
    if (state.referenceTarget.value?.nodeId === primaryNodeId) closeReferencePanel();
  }

  function updatePrimaryViewState(viewState: ReaderViewState) {
    if (!state.readingTarget.value) return;
    commitPrimaryStack(updateCurrentEntryViewState(primaryStack(), viewState));
    state.readingTarget.value = { ...state.readingTarget.value, viewState: { ...viewState } };
  }

  function updateReferenceViewState(viewState: ReaderViewState) {
    if (!state.referenceTarget.value) return;
    commitReferenceStack(updateCurrentEntryViewState(referenceStack(), viewState));
    state.referenceTarget.value = { ...state.referenceTarget.value, viewState: { ...viewState } };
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

  /**
   * Opens a cited source in the single reusable Reference Panel without replacing the Primary Reader
   * or moving the Canvas viewport. Detects citation loops back to the Primary Reader and surfaces
   * a recoverable inline cue instead of duplicating the primary document.
   */
  function openReference(request: SourceReaderRequest, options: OpenReferenceOptions = {}) {
    state.referenceLoopCue.value = undefined;
    const primary = state.readingTarget.value;
    if (primary && primary.nodeId === request.nodeId) {
      if (state.referenceTarget.value && !options.resetStack) {
        const node = state.nodes.value.find(
          (candidate) => candidate.id === request.nodeId && !candidate.hidden,
        );
        state.referenceLoopCue.value = {
          nodeId: request.nodeId,
          nodeTitle: request.nodeTitle ?? node?.data.title,
          locator: request.locator,
          quote: request.quote ?? request.locator?.quote?.exact,
          nonce: nextNonce(state.referenceLoopCue.value?.nonce),
        };
        return;
      }
      openSourceReader({ ...request, autoplay: false });
      return;
    }

    const pane = resolvePane(request.nodeId, request.pane) ?? request.pane ?? "read";
    const snapshot = buildSnapshot(request, pane);
    const baseStack: ReaderNavigationStack = options.resetStack
      ? { entries: [], index: -1 }
      : referenceStack();
    const nextStack = pushNavigationEntry(baseStack, snapshot, MAX_READING_HISTORY);
    commitReferenceStack(nextStack);
    state.referenceTarget.value = toReadingTarget(
      currentNavigationEntry(nextStack) ?? snapshot,
      state.referenceTarget.value?.nonce,
      false,
    );
  }

  function stepReferenceHistory(delta: -1 | 1) {
    state.referenceLoopCue.value = undefined;
    const nextStack = stepNavigationStack(referenceStack(), delta);
    if (nextStack.index === state.referenceHistoryIndex.value) return;
    const entry = currentNavigationEntry(nextStack);
    if (!entry) return;
    commitReferenceStack(nextStack);
    const pane = resolvePane(entry.nodeId, entry.pane) ?? entry.pane;
    state.referenceTarget.value = toReadingTarget(
      { ...entry, pane },
      state.referenceTarget.value?.nonce,
      false,
    );
  }

  function jumpReferenceHistory(targetIndex: number) {
    state.referenceLoopCue.value = undefined;
    const nextStack = jumpNavigationStack(referenceStack(), targetIndex);
    if (nextStack.index === state.referenceHistoryIndex.value) return;
    const entry = currentNavigationEntry(nextStack);
    if (!entry) return;
    commitReferenceStack(nextStack);
    const pane = resolvePane(entry.nodeId, entry.pane) ?? entry.pane;
    state.referenceTarget.value = toReadingTarget(
      { ...entry, pane },
      state.referenceTarget.value?.nonce,
      false,
    );
  }

  function promoteReferenceToPrimary() {
    const reference = state.referenceTarget.value;
    if (!reference) return;
    const pane = resolvePane(reference.nodeId, reference.pane);
    if (!pane) return;
    openSourceReader({
      nodeId: reference.nodeId,
      pane,
      locator: reference.locator,
      quote: reference.quote,
      viewState: reference.viewState,
      citationState: reference.citationState,
      nodeTitle: reference.nodeTitle,
      autoplay: false,
    });
    closeReferencePanel();
  }

  function focusPrimaryFromLoopCue() {
    const cue = state.referenceLoopCue.value;
    if (!cue) return;
    state.referenceLoopCue.value = undefined;
    openSourceReader({
      nodeId: cue.nodeId,
      pane: "read",
      locator: cue.locator,
      quote: cue.quote,
      nodeTitle: cue.nodeTitle,
      autoplay: false,
    });
  }

  function dismissReferenceLoopCue() {
    state.referenceLoopCue.value = undefined;
  }

  function closeReferencePanel() {
    state.referenceTarget.value = undefined;
    state.referenceHistory.value = [];
    state.referenceHistoryIndex.value = -1;
    state.referenceLoopCue.value = undefined;
  }

  function closeSourceReader() {
    closeReferencePanel();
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

  function setBackgroundPattern(pattern: CanvasBackgroundPattern | undefined) {
    state.backgroundPattern.value = pattern;
  }

  function openSource(target: KnowledgePeekTarget, options: OpenSourceOptions = {}) {
    if (!["canvas", "document"].includes(state.surface.value.kind)) {
      throw new Error("Source context is unavailable");
    }
    openSourceReader({
      nodeId: target.nodeId,
      locator: target.locator,
      quote: target.text ?? target.locator.quote?.exact,
      nodeTitle: target.nodeTitle,
      pane: "read",
      autoplay: false,
    });
    if (state.surface.value.kind === "canvas" && options.reveal !== false) {
      placement.requestReveal([target.nodeId], "ensure-visible");
    }
  }

  function openKnowledgeHealth() {
    state.knowledgeHealthOpen.value = true;
  }

  async function openEditorAtSource(target: KnowledgePeekTarget) {
    const node = state.nodes.value.find((candidate) => candidate.id === target.nodeId);
    if (!node || !["note", "markdown"].includes(node.data.kind)) {
      throw new Error("Source is not editable in Knovum");
    }
    await openDocumentEditor(node.id);
    state.editorLocateRequest.value = {
      nodeId: node.id,
      locator: target.locator,
      nonce: nextNonce(state.editorLocateRequest.value?.nonce),
    };
  }

  return {
    requestAsk,
    clearAskScopeRequest,
    openSource,
    openSourceReader,
    setReadingPane,
    stepReadingHistory,
    updatePrimaryViewState,
    openReference,
    stepReferenceHistory,
    jumpReferenceHistory,
    updateReferenceViewState,
    promoteReferenceToPrimary,
    focusPrimaryFromLoopCue,
    dismissReferenceLoopCue,
    closeReferencePanel,
    closeSourceReader,
    setReaderWidth,
    setSplitReaderWidth,
    setReferenceWidth,
    toggleReaderFocusMode,
    setBackgroundPattern,
    openKnowledgeHealth,
    openEditorAtSource,
  };
}
