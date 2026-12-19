import { computed, shallowRef, watch, type Ref } from "vue";

import { loadGroundedDocumentProvenance } from "../actions/derivation-provenance";
import { findGroundedCitation } from "../model/knowledge/grounded-citation";
import type { GroundedCitation } from "../model/knowledge/schema/grounded-citation";
import type { ReaderLocationSnapshot, ReaderViewState } from "../model/reading/reader-navigation-snapshot";
import {
  currentNavigationEntry,
  EMPTY_NAVIGATION_STACK,
  jumpNavigationStack,
  pushNavigationEntry,
  stepNavigationStack,
  updateCurrentEntryViewState,
  type ReaderNavigationStack,
} from "../model/reading/reader-navigation-stack";
import {
  buildCitationReaderRequest,
  toReadingTarget,
  type SourceReaderPane,
  type SourceReaderRequest,
  type SourceReadingTarget,
} from "../session/source-reader-target";
import type { DocumentSession } from "./document-session-store";

function resolveRequestQuote(request: SourceReaderRequest): string | undefined {
  return request.quote ?? request.locator?.quote?.exact;
}

function buildEditorSnapshot(request: SourceReaderRequest): ReaderLocationSnapshot {
  const quote = resolveRequestQuote(request);
  return {
    nodeId: request.nodeId,
    pane: request.pane ?? "read",
    ...(request.locator ? { locator: request.locator } : {}),
    ...(quote !== undefined ? { quote } : {}),
    ...(request.viewState ? { viewState: { ...request.viewState } } : {}),
    ...(request.citationState ? { citationState: request.citationState } : {}),
    ...(request.nodeTitle !== undefined ? { nodeTitle: request.nodeTitle } : {}),
  };
}

/**
 * Tracks grounded citations and a full nested ReaderNavigationStack for an open Tiptap document
 * session, refreshing whenever the node, its revision, or external content reloads change.
 */
export function useEditorCitations(session: DocumentSession, active: Ref<boolean>) {
  const editorNode = session.node;
  const groundedCitations = shallowRef<readonly GroundedCitation[]>([]);
  const sourceStack = shallowRef<ReaderNavigationStack>(EMPTY_NAVIGATION_STACK);
  const sourceReadingTarget = shallowRef<SourceReadingTarget>();
  let citationsNonce = 0;

  const sourceHistory = computed(() => sourceStack.value.entries);
  const sourceHistoryIndex = computed(() => sourceStack.value.index);

  async function refresh() {
    citationsNonce += 1;
    const current = citationsNonce;
    const node = editorNode.value;
    if (node.data.kind !== "markdown") {
      groundedCitations.value = [];
      return;
    }
    try {
      const provenance = await loadGroundedDocumentProvenance(node.id);
      if (current === citationsNonce) groundedCitations.value = provenance?.citations ?? [];
    } catch {
      if (current === citationsNonce) groundedCitations.value = [];
    }
  }

  function pushSourceRequest(request: SourceReaderRequest) {
    if (!active.value) return;
    const snapshot = buildEditorSnapshot(request);
    const nextStack = pushNavigationEntry(sourceStack.value, snapshot);
    sourceStack.value = nextStack;
    const entry = currentNavigationEntry(nextStack) ?? snapshot;
    sourceReadingTarget.value = toReadingTarget(entry, sourceReadingTarget.value?.nonce);
  }

  function openGroundedCitation(citation: GroundedCitation) {
    if (!active.value) return;
    const request = buildCitationReaderRequest(citation);
    if (request) pushSourceRequest(request);
  }

  async function openCitationIndex(index: number) {
    const node = editorNode.value;
    if (!active.value || node.data.kind !== "markdown") return;
    const cached = findGroundedCitation(groundedCitations.value, index);
    if (cached) {
      openGroundedCitation(cached);
      return;
    }
    await refresh();
    const citation = findGroundedCitation(groundedCitations.value, index);
    if (citation) openGroundedCitation(citation);
  }

  function stepSourceHistory(delta: -1 | 1) {
    const nextStack = stepNavigationStack(sourceStack.value, delta);
    if (nextStack.index === sourceStack.value.index) return;
    const entry = currentNavigationEntry(nextStack);
    if (!entry) return;
    sourceStack.value = nextStack;
    sourceReadingTarget.value = toReadingTarget(entry, sourceReadingTarget.value?.nonce);
  }

  function jumpSourceHistory(index: number) {
    const nextStack = jumpNavigationStack(sourceStack.value, index);
    if (nextStack.index === sourceStack.value.index) return;
    const entry = currentNavigationEntry(nextStack);
    if (!entry) return;
    sourceStack.value = nextStack;
    sourceReadingTarget.value = toReadingTarget(entry, sourceReadingTarget.value?.nonce);
  }

  function updateSourceViewState(viewState: ReaderViewState) {
    if (!sourceReadingTarget.value) return;
    sourceStack.value = updateCurrentEntryViewState(sourceStack.value, viewState);
  }

  function closeSourceReading() {
    sourceStack.value = EMPTY_NAVIGATION_STACK;
    sourceReadingTarget.value = undefined;
  }

  function openWikiLinkSource(nodeId: string, pane: SourceReaderPane = "read") {
    pushSourceRequest({ nodeId, pane });
  }

  async function isGroundedMarkdownDocument() {
    if (editorNode.value.data.kind !== "markdown") return false;
    const provenance = await loadGroundedDocumentProvenance(editorNode.value.id);
    groundedCitations.value = provenance?.citations ?? [];
    return provenance !== null;
  }

  watch(
    () => [
      editorNode.value.id,
      editorNode.value.data.kind,
      editorNode.value.data.knowledgeRevision,
      session.contentVersion.value,
    ],
    () => void refresh(),
    { immediate: true },
  );

  return {
    groundedCitations,
    sourceReadingTarget,
    sourceHistory,
    sourceHistoryIndex,
    openGroundedCitation,
    openCitationIndex,
    openWikiLinkSource,
    openNestedSource: pushSourceRequest,
    stepSourceHistory,
    jumpSourceHistory,
    updateSourceViewState,
    closeSourceReading,
    isGroundedMarkdownDocument,
  };
}
