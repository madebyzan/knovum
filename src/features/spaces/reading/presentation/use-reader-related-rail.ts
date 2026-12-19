import { storeToRefs } from "pinia";
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { spaceAssetSource, spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceWebsitePayload } from "../../model/nodes/capabilities";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import { useRelatedContent } from "../../session/knowledge/queries/use-related-content";
import { buildDefaultSourceReaderRequest, classifyReadableSource } from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import { projectRelatedNodePreview, type RelatedNodePreview } from "../related-node-preview-projection";

interface CachedRelatedNodePreview {
  readonly payload: SpaceCanvasNode["data"];
  readonly snippet: string | undefined;
  readonly preview: RelatedNodePreview;
}

function buildCachedRelatedPreview(
  neighbor: SpaceCanvasNode,
  snippet: string | undefined,
  cached: CachedRelatedNodePreview | undefined,
): CachedRelatedNodePreview {
  const payload = neighbor.data;
  if (cached && cached.payload === payload && cached.snippet === snippet) {
    return cached;
  }
  const thumbnail = spaceCanvasOverviewSource(payload) || undefined;
  const favicon =
    isSpaceWebsitePayload(payload) && payload.faviconPath ? spaceAssetSource(payload.faviconPath) : undefined;
  return {
    payload,
    snippet,
    preview: projectRelatedNodePreview(neighbor, snippet, { thumbnail, favicon }),
  };
}

function locateRelatedNode(targetNodeId: string) {
  revealSpaceNode(targetNodeId);
}

/**
 * Projects semantically related nodes for the active primary reading target into a slim
 * vertical gallery rail docked beside the canvas.
 */
export function useReaderRelatedRail(nodeId: MaybeRefOrGetter<string | undefined>) {
  const store = useSpaceStore();
  const { activeSpaceId } = storeToRefs(store);

  const resolvedNodeId = computed(() => toValue(nodeId));
  const collapsed = shallowRef(false);

  const { query } = useRelatedContent(activeSpaceId, () => resolvedNodeId.value ?? "");
  let previewCache = new Map<string, CachedRelatedNodePreview>();

  const relatedNodes = computed<readonly RelatedNodePreview[]>(() => {
    const activeNodeId = resolvedNodeId.value;
    const relatedMatches = query.data.value?.matches;
    if (!activeNodeId || !relatedMatches?.length) {
      previewCache.clear();
      return [];
    }
    const nodeIndex = store.nodeById;
    const nextCache = new Map<string, CachedRelatedNodePreview>();
    const nextPreviews: RelatedNodePreview[] = [];

    for (const match of relatedMatches) {
      if (match.nodeId === activeNodeId) continue;
      const neighbor = nodeIndex.get(match.nodeId);
      if (!neighbor) continue;
      const resolved = buildCachedRelatedPreview(neighbor, match.snippet, previewCache.get(match.nodeId));
      nextCache.set(match.nodeId, resolved);
      nextPreviews.push(resolved.preview);
    }

    previewCache = nextCache;
    return nextPreviews;
  });

  const hasRelatedNodes = computed(() => relatedNodes.value.length > 0);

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
    hasRelatedNodes,
    openRelatedNode,
    locateRelatedNode,
  };
}
