import { storeToRefs } from "pinia";
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { spaceAssetSource, spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import { useRelatedContent } from "../../knowledge/queries/use-related-content";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceWebsitePayload } from "../../model/nodes/capabilities";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import { buildDefaultSourceReaderRequest, classifyReadableSource } from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import { projectRelatedNodePreview, type RelatedNodePreview } from "../related-node-preview-projection";

const MAX_PEEK_THUMBNAILS = 2;

interface CachedRelatedPreview {
  readonly payload: SpaceCanvasNode["data"];
  readonly snippet: string | undefined;
  readonly preview: RelatedNodePreview;
}

function buildCachedRelatedPreview(
  neighbor: SpaceCanvasNode,
  snippet: string | undefined,
  cached: CachedRelatedPreview | undefined,
): CachedRelatedPreview {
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
  let previewCache = new Map<string, CachedRelatedPreview>();

  const relatedNodes = computed<readonly RelatedNodePreview[]>(() => {
    const id = resolvedNodeId.value;
    const items = query.data.value?.items;
    if (!id || !items?.length) {
      previewCache.clear();
      return [];
    }
    const nodeIndex = store.nodeById;
    const nextCache = new Map<string, CachedRelatedPreview>();
    const nextPreviews: RelatedNodePreview[] = [];

    for (const entry of items) {
      if (entry.nodeId === id) continue;
      const neighbor = nodeIndex.get(entry.nodeId);
      if (!neighbor) continue;
      const resolved = buildCachedRelatedPreview(neighbor, entry.snippet, previewCache.get(entry.nodeId));
      nextCache.set(entry.nodeId, resolved);
      nextPreviews.push(resolved.preview);
    }

    previewCache = nextCache;
    return nextPreviews;
  });

  const peekThumbnails = computed<readonly string[]>(() => {
    const thumbnails: string[] = [];
    for (const preview of relatedNodes.value) {
      if (preview.variant === "audio" || preview.variant === "document" || preview.variant === "website") {
        continue;
      }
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
