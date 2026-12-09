import { shallowRef, watch, type Ref } from "vue";

import { loadGroundedDocumentMetadata } from "../derivation/derivation-metadata";
import { findGroundedCitation, groundedCitationPeekTarget } from "../model/knowledge/grounded-citation";
import type { GroundedCitation } from "../model/knowledge/schema/grounded-citation";
import type { SourceReaderPane, SourceReadingTarget } from "../session/source-reader-target";
import type { DocumentSession } from "./document-session-store";

/**
 * Tracks grounded citations and source-peek state for an open Tiptap document session,
 * refreshing whenever the node, its revision, or external content reloads change.
 */
export function useEditorCitations(session: DocumentSession, active: Ref<boolean>) {
  const editorNode = session.node;
  const groundedCitations = shallowRef<readonly GroundedCitation[]>([]);
  const sourceReadingTarget = shallowRef<SourceReadingTarget>();
  let citationsNonce = 0;

  async function refresh() {
    citationsNonce += 1;
    const current = citationsNonce;
    const node = editorNode.value;
    if (node.data.kind !== "markdown") {
      groundedCitations.value = [];
      return;
    }
    try {
      const metadata = await loadGroundedDocumentMetadata(node.id);
      if (current === citationsNonce) groundedCitations.value = metadata?.citations ?? [];
    } catch {
      if (current === citationsNonce) groundedCitations.value = [];
    }
  }

  function openGroundedCitation(citation: GroundedCitation) {
    if (!active.value) return;
    const target = groundedCitationPeekTarget(citation);
    if (!target) return;
    sourceReadingTarget.value = {
      nodeId: target.nodeId,
      pane: "read",
      locator: target.locator,
      quote: target.text ?? target.locator.quote?.exact,
      nonce: Math.max(Date.now(), (sourceReadingTarget.value?.nonce ?? 0) + 1),
    };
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

  function closeSourceReading() {
    sourceReadingTarget.value = undefined;
  }

  function openWikiLinkSource(nodeId: string, pane: SourceReaderPane = "read") {
    if (!active.value) return;
    sourceReadingTarget.value = {
      nodeId,
      pane,
      nonce: Math.max(Date.now(), (sourceReadingTarget.value?.nonce ?? 0) + 1),
    };
  }

  async function isGroundedMarkdownDocument() {
    if (editorNode.value.data.kind !== "markdown") return false;
    const metadata = await loadGroundedDocumentMetadata(editorNode.value.id);
    groundedCitations.value = metadata?.citations ?? [];
    return metadata !== null;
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
    openGroundedCitation,
    openCitationIndex,
    openWikiLinkSource,
    closeSourceReading,
    isGroundedMarkdownDocument,
  };
}
