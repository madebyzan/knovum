import { clamp } from "es-toolkit";
import { storeToRefs } from "pinia";
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import { spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import { useRelatedContent } from "../../knowledge/queries/use-related-content";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceMediaPayload, isSpaceWebsitePayload } from "../../model/nodes/capabilities";
import type { SpaceNodeKind, SpaceNodePayload } from "../../model/nodes/node-payload";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import {
  buildDefaultSourceReaderRequest,
  classifyReadableSource,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";

export type RelatedNodePreviewVariant = "image" | "video" | "website" | "document";

export interface RelatedNodePreview {
  readonly id: string;
  readonly node: SpaceCanvasNode;
  readonly variant: RelatedNodePreviewVariant;
  readonly title: string;
  readonly kind: SpaceNodeKind;
  readonly thumbnail: string | undefined;
  readonly aspectRatio: number | undefined;
  readonly durationLabel: string | undefined;
  readonly domainLabel: string | undefined;
}

const MIN_IMAGE_ASPECT_RATIO = 0.8;
const MAX_IMAGE_ASPECT_RATIO = 1.55;
const MAX_PEEK_THUMBNAILS = 2;

function resolvePreviewVariant(data: SpaceNodePayload, hasThumbnail: boolean): RelatedNodePreviewVariant {
  if (data.kind === "image" && hasThumbnail) return "image";
  if (data.kind === "video" && hasThumbnail) return "video";
  if (data.kind === "website" && hasThumbnail) return "website";
  return "document";
}

function resolveImageAspectRatio(data: SpaceNodePayload): number | undefined {
  if (data.kind !== "image") return undefined;
  const { intrinsicWidth: w, intrinsicHeight: h } = data;
  if (!w || !h || w <= 0 || h <= 0) return undefined;
  return clamp(w / h, MIN_IMAGE_ASPECT_RATIO, MAX_IMAGE_ASPECT_RATIO);
}

function resolveDomainLabel(data: SpaceNodePayload): string | undefined {
  if (!isSpaceWebsitePayload(data)) return undefined;
  if (data.siteName?.trim()) return data.siteName.trim();
  try {
    return new URL(data.url).hostname.replace(/^www\./u, "");
  } catch {
    return undefined;
  }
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

  const relatedNodes = computed<readonly RelatedNodePreview[]>(() => {
    const id = resolvedNodeId.value;
    if (!id) return [];
    const nodeIndex = store.nodeById;
    return (query.data.value?.items ?? []).flatMap((entry) => {
      if (entry.nodeId === id) return [];
      const neighbor = nodeIndex.get(entry.nodeId);
      if (!neighbor) return [];
      const data = neighbor.data;
      const thumbnail = spaceCanvasOverviewSource(data);
      const variant = resolvePreviewVariant(data, Boolean(thumbnail));
      const durationLabel =
        isSpaceMediaPayload(data) && data.durationSeconds
          ? formatDurationMs(data.durationSeconds * 1000)
          : undefined;
      return [
        {
          id: entry.nodeId,
          node: neighbor,
          variant,
          title: data.title,
          kind: data.kind,
          thumbnail: variant === "document" ? undefined : thumbnail,
          aspectRatio: resolveImageAspectRatio(data),
          durationLabel,
          domainLabel: resolveDomainLabel(data),
        },
      ];
    });
  });

  const peekThumbnails = computed<readonly string[]>(() => {
    const result: string[] = [];
    for (const preview of relatedNodes.value) {
      if (!preview.thumbnail) continue;
      result.push(preview.thumbnail);
      if (result.length >= MAX_PEEK_THUMBNAILS) break;
    }
    return result;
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
