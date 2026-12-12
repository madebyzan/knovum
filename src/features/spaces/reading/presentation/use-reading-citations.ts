import { computed, inject, onBeforeUnmount, shallowRef, watch } from "vue";

import type { MarkdownCitations } from "../../../../shared/rich-content/markdown-renderer";
import { loadGroundedDocumentMetadata } from "../../derivation/derivation-metadata";
import { useCitationHover } from "../../knowledge/presentation/use-citation-hover";
import { findCitationTrigger, parseCitationLinkIndex } from "../../model/knowledge/citation-trigger";
import { findGroundedCitation, groundedCitationPeekTarget } from "../../model/knowledge/grounded-citation";
import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { useSpaceStore } from "../../session/space-store";
import { activateSpatialTether, clearSpatialTether } from "../spatial-tether-session";
import { READER_CITATION_OPEN_KEY } from "./reader-view-state-bridge";

const EMPTY_CITATIONS: MarkdownCitations = new Map();

function citationRevisionKey(node: SpaceCanvasNode | undefined) {
  if (!node) return [undefined, false, undefined] as const;
  if (node.data.kind === "markdown") return [node.id, true, node.data.knowledgeRevision] as const;
  if (node.data.kind === "file") return [node.id, true, node.data.sourceRevision] as const;
  return [node.id, false, undefined] as const;
}

/**
 * Unified reading-surface citation controller for grounded Markdown, PDF, DOCX, and HTML documents.
 * Loads persisted citation metadata once and drives both hover previews (`SpaceCitationPreview`),
 * cross-seam spatial tether highlights, and click-to-navigate into the active reader host.
 */
export function useReadingCitations(node: () => SpaceCanvasNode | undefined) {
  const store = useSpaceStore();
  const hostOpenCitation = inject(READER_CITATION_OPEN_KEY, undefined);
  const citations = shallowRef<readonly GroundedCitation[]>([]);
  const hover = useCitationHover(citations);
  let requestNonce = 0;
  let tetheredNodeId: string | undefined;

  watch(hover.active, (preview) => {
    const sourceId = node()?.id;
    const targetId = preview?.citation.nodeId;
    if (!preview || !sourceId || !targetId || targetId === sourceId) {
      if (tetheredNodeId) {
        clearSpatialTether(tetheredNodeId);
        tetheredNodeId = undefined;
      }
      return;
    }
    tetheredNodeId = targetId;
    activateSpatialTether({
      sourceNodeId: sourceId,
      targetNodeId: targetId,
      originClientX: preview.originPoint.x,
      originClientY: preview.originPoint.y,
    });
  });

  onBeforeUnmount(() => {
    if (tetheredNodeId) clearSpatialTether(tetheredNodeId);
  });

  watch(
    () => citationRevisionKey(node()),
    async ([id, supported]) => {
      hover.dismiss();
      requestNonce += 1;
      const current = requestNonce;
      if (!id || !supported) {
        citations.value = [];
        return;
      }
      try {
        const metadata = await loadGroundedDocumentMetadata(id);
        if (current !== requestNonce) return;
        citations.value = metadata?.citations ?? [];
      } catch {
        if (current !== requestNonce) return;
        citations.value = [];
      }
    },
    { immediate: true },
  );

  const citationMap = computed<MarkdownCitations>(() => {
    if (!citations.value.length) return EMPTY_CITATIONS;
    return new Map(citations.value.map((item) => [item.index, item.state === "current"]));
  });

  function openCitation(citation: GroundedCitation | undefined) {
    hover.dismiss();
    if (!citation) return;
    if (hostOpenCitation) {
      hostOpenCitation(citation);
      return;
    }
    const target = groundedCitationPeekTarget(citation);
    if (target) store.openSource(target);
  }

  function openCitationIndex(index: number) {
    openCitation(findGroundedCitation(citations.value, index));
  }

  /** Intercepts clicks on rendered `https://knovum.local/cite/{n}` links inside PDF/DOCX/HTML viewers. */
  function onCitationLinkClick(event: MouseEvent) {
    const match = findCitationTrigger(event.target);
    if (!match || parseCitationLinkIndex(match.element.getAttribute("href")) === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    openCitationIndex(match.index);
  }

  return {
    citations,
    citationMap,
    hover,
    openCitation,
    openCitationIndex,
    onCitationLinkClick,
  };
}
