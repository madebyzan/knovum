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
  buildSourceReaderLocator,
  classifyReadableSource,
  defaultSourceLocation,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";

export type ReaderContextPreviewVariant = "image" | "video" | "website" | "document";

export interface ReaderContextRailItem {
  readonly id: string;
  readonly node: SpaceCanvasNode;
  readonly variant: ReaderContextPreviewVariant;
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

function resolvePreviewVariant(data: SpaceNodePayload, hasThumbnail: boolean): ReaderContextPreviewVariant {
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

/**
 * Projects semantically related nodes for the active primary reading target into a calm,
 * slim vertical gallery rail floating along the canvas margin.
 */
export function useReaderContextRail(nodeId: MaybeRefOrGetter<string | undefined>) {
  const store = useSpaceStore();
  const { activeSpaceId, nodes } = storeToRefs(store);

  const resolvedNodeId = computed(() => toValue(nodeId));
  const collapsed = shallowRef(false);

  const { query } = useRelatedContent(activeSpaceId, resolvedNodeId);
  const nodeById = computed(() => new Map(nodes.value.map((node) => [node.id, node])));

  const items = computed<readonly ReaderContextRailItem[]>(() => {
    const id = resolvedNodeId.value;
    if (!id) return [];
    return (query.data.value?.items ?? []).flatMap((entry) => {
      if (entry.nodeId === id) return [];
      const neighbor = nodeById.value.get(entry.nodeId);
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
    for (const item of items.value) {
      if (!item.thumbnail) continue;
      result.push(item.thumbnail);
      if (result.length >= MAX_PEEK_THUMBNAILS) break;
    }
    return result;
  });

  const totalCount = computed(() => items.value.length);
  const hasAny = computed(() => totalCount.value > 0);

  function openItem(item: ReaderContextRailItem, event?: MouseEvent) {
    if (event && (event.metaKey || event.ctrlKey)) {
      revealSpaceNode(item.node.id);
      return;
    }
    if (classifyReadableSource(item.node.data)) {
      store.openReference(
        {
          nodeId: item.node.id,
          nodeTitle: item.node.data.title,
          locator: buildSourceReaderLocator(item.node.data, defaultSourceLocation(item.node.data)),
          pane: "read",
        },
        { resetStack: true },
      );
      return;
    }
    revealSpaceNode(item.node.id);
  }

  function locateItem(nodeIdToReveal: string) {
    revealSpaceNode(nodeIdToReveal);
  }

  return {
    collapsed,
    items,
    peekThumbnails,
    totalCount,
    hasAny,
    openItem,
    locateItem,
  };
}
