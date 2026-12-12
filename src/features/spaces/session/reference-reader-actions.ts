import type { ReaderLocationSnapshot, ReaderViewState } from "../model/reading/reader-navigation-snapshot";
import {
  currentNavigationEntry,
  jumpNavigationStack,
  pushNavigationEntry,
  stepNavigationStack,
  updateCurrentEntryViewState,
  type ReaderNavigationStack,
} from "../model/reading/reader-navigation-stack";
import type { SpaceState } from "./session-state";
import {
  nextReaderNonce,
  toReadingTarget,
  type SourceReaderPane,
  type SourceReaderRequest,
} from "./source-reader-target";

const MAX_REFERENCE_HISTORY = 40;

export interface OpenReferenceOptions {
  /** Starts a fresh reference chain when triggered from Primary Reader rather than from inside the Reference Reader. */
  resetStack?: boolean;
}

export interface ReferenceReaderActionContext {
  resolvePane: (nodeId: string, requested?: SourceReaderPane) => SourceReaderPane | undefined;
  resolveRequestTitle: (request: SourceReaderRequest) => string | undefined;
  buildSnapshot: (request: SourceReaderRequest, pane: SourceReaderPane) => ReaderLocationSnapshot;
  openPrimary: (request: SourceReaderRequest) => void;
}

export function createReferenceReaderActions(state: SpaceState, context: ReferenceReaderActionContext) {
  function referenceStack(): ReaderNavigationStack {
    return { entries: state.referenceHistory.value, index: state.referenceHistoryIndex.value };
  }

  function commitReferenceStack(stack: ReaderNavigationStack) {
    state.referenceHistory.value = stack.entries;
    state.referenceHistoryIndex.value = stack.index;
  }

  function applyReferenceStack(nextStack: ReaderNavigationStack, fallback?: ReaderLocationSnapshot) {
    const entry = currentNavigationEntry(nextStack) ?? fallback;
    if (!entry) return;
    commitReferenceStack(nextStack);
    const pane = context.resolvePane(entry.nodeId, entry.pane) ?? entry.pane;
    state.referenceTarget.value = toReadingTarget(
      { ...entry, pane },
      state.referenceTarget.value?.nonce,
      false,
    );
  }

  function recordReferenceLoopCue(request: SourceReaderRequest) {
    state.referenceLoopCue.value = {
      nodeId: request.nodeId,
      nodeTitle: context.resolveRequestTitle(request),
      locator: request.locator,
      quote: request.quote ?? request.locator?.quote?.exact,
      nonce: nextReaderNonce(state.referenceLoopCue.value?.nonce),
    };
  }

  function updateReferenceViewState(viewState: ReaderViewState) {
    if (!state.referenceTarget.value) return;
    commitReferenceStack(updateCurrentEntryViewState(referenceStack(), viewState));
    state.referenceTarget.value = { ...state.referenceTarget.value, viewState: { ...viewState } };
  }

  /**
   * Opens a cited source in the single reusable Reference Reader without replacing the Primary Reader
   * or moving the Canvas viewport. Detects citation loops back to the Primary Reader and surfaces
   * a recoverable inline cue instead of duplicating the primary document.
   */
  function openReference(request: SourceReaderRequest, options: OpenReferenceOptions = {}) {
    state.referenceLoopCue.value = undefined;
    if (state.readingTarget.value?.nodeId === request.nodeId) {
      if (state.referenceTarget.value && !options.resetStack) {
        recordReferenceLoopCue(request);
      } else {
        context.openPrimary({ ...request, autoplay: false });
      }
      return;
    }
    const pane = context.resolvePane(request.nodeId, request.pane) ?? request.pane ?? "read";
    const snapshot = context.buildSnapshot(request, pane);
    const baseStack: ReaderNavigationStack = options.resetStack
      ? { entries: [], index: -1 }
      : referenceStack();
    applyReferenceStack(pushNavigationEntry(baseStack, snapshot, MAX_REFERENCE_HISTORY), snapshot);
  }

  function stepReferenceHistory(delta: -1 | 1) {
    state.referenceLoopCue.value = undefined;
    const nextStack = stepNavigationStack(referenceStack(), delta);
    if (nextStack.index === state.referenceHistoryIndex.value) return;
    applyReferenceStack(nextStack);
  }

  function jumpReferenceHistory(targetIndex: number) {
    state.referenceLoopCue.value = undefined;
    const nextStack = jumpNavigationStack(referenceStack(), targetIndex);
    if (nextStack.index === state.referenceHistoryIndex.value) return;
    applyReferenceStack(nextStack);
  }

  function closeReferencePanel() {
    state.referenceTarget.value = undefined;
    state.referenceHistory.value = [];
    state.referenceHistoryIndex.value = -1;
    state.referenceLoopCue.value = undefined;
  }

  function promoteReferenceToPrimary() {
    const reference = state.referenceTarget.value;
    if (!reference) return;
    const pane = context.resolvePane(reference.nodeId, reference.pane);
    if (!pane) return;
    context.openPrimary({ ...reference, pane, autoplay: false });
    closeReferencePanel();
  }

  function focusPrimaryFromLoopCue() {
    const cue = state.referenceLoopCue.value;
    if (!cue) return;
    state.referenceLoopCue.value = undefined;
    context.openPrimary({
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

  return {
    openReference,
    stepReferenceHistory,
    jumpReferenceHistory,
    updateReferenceViewState,
    promoteReferenceToPrimary,
    focusPrimaryFromLoopCue,
    dismissReferenceLoopCue,
    closeReferencePanel,
  };
}
