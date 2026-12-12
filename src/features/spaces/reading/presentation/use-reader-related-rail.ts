import { storeToRefs } from "pinia";
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { spaceAssetSource, spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import { useRelatedContent } from "../../knowledge/queries/use-related-content";
import { isSpaceWebsitePayload } from "../../model/nodes/capabilities";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import { buildDefaultSourceReaderRequest, classifyReadableSource } from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import {
  projectRelatedNodePreview,
  type RelatedNodePreview,
  type RelatedNodePreviewVariant,
} from "./related-node-preview-projection";

export type { RelatedNodePreview, RelatedNodePreviewVariant };

const MAX_PEEK_THUMBNAILS = 2;

function locateRelatedNode(nodeIdToReveal: string) {
  revealSpaceNode(nodeIdToReveal);
}

/**
 * Projects semantically related nodes for the active primary reading target into a calm,
 * slim vertical gallery rail floating along the canvas margin.
 */
export function useReaderRelatedRail(nodeId: MaybeRefOrGetter<string | undefined>) {
  const store = useSpaceStore();
  const { activeSpaceId } = storeToRefs(store);

  const resolvedNodeId = computed(() => toValue(nodeId));
  const collapsed = shallowRef(false);

  const { query } = useRelatedContent(activeSpaceId, () => resolvedNodeId.value ?? "");

  const relatedNodes = computed<readonly RelatedNodePreview[]>(() => {
    const id = resolvedNodeId.value;
    if (!id) return [];
    const nodeIndex = store.nodeById;
    return (query.data.value?.items ?? []).flatMap((entry) => {
      if (entry.nodeId === id) return [];
      const neighbor = nodeIndex.get(entry.nodeId);
      if (!neighbor) return [];
      const data = neighbor.data;
      const thumbnail = spaceCanvasOverviewSource(data) || undefined;
      const favicon =
        isSpaceWebsitePayload(data) && data.faviconPath ? spaceAssetSource(data.faviconPath) : undefined;
      return [projectRelatedNodePreview(neighbor, entry.snippet, { thumbnail, favicon })];
    });
  });

  const peekThumbnails = computed<readonly string[]>(() => {
    const thumbnails: string[] = [];
    for (const preview of relatedNodes.value) {
      if (!preview.thumbnail) continue;
      thumbnails.push(preview.thumbnail);
      if (thumbnails.length >= MAX_PEEK_THUMBNAILS) break;
    }
    return thumbnails;
  });

  const totalCount = computed(() => relatedNodes.value.length);
  const hasRelatedNodes = computed(() => totalCount.value > 0);

  function openRelatedNode(preview: RelatedNodePreview, event?: MouseEvent) {
    if (event && (event.metaKey || event.ctrlKey)) {
      revealSpaceNode(preview.node.id);
      return;
    }
    if (classifyReadableSource(preview.node.data)) {
      store.openReference(buildDefaultSourceReaderRequest(preview.node), { resetStack: true });
      return;
    }
    revealSpaceNode(preview.node.id);
  }

  return {
    collapsed,
    relatedNodes,
    peekThumbnails,
    totalCount,
    hasRelatedNodes,
    openRelatedNode,
    locateRelatedNode,
  };
}
