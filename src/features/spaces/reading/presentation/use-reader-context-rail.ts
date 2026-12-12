import { clamp } from "es-toolkit";
import { storeToRefs } from "pinia";
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import { spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import { useRelatedContent } from "../../knowledge/queries/use-related-content";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceMediaPayload, isSpaceWebsitePayload } from "../../model/nodes/capabilities";
import type { SpaceNodeKind, SpaceNodePayload } from "../../model/nodes/node-payload";
import { isSymmetricRelationKind, type SpaceRelationKind } from "../../model/relations/relation";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import {
  buildSourceReaderLocator,
  classifyReadableSource,
  defaultSourceLocation,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";

export type ReaderContextRailTab = "related" | "relations";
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
  readonly excerpt: string | undefined;
  readonly relationLabel: string | undefined;
  readonly direction: "incoming" | "outgoing" | "symmetric" | undefined;
}

const MIN_IMAGE_ASPECT_RATIO = 0.78;
const MAX_IMAGE_ASPECT_RATIO = 1.65;
const EXCERPT_MAX_CHARS = 96;
const COLLAPSED_PEEK_COUNT = 3;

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

function resolveExcerpt(data: SpaceNodePayload): string | undefined {
  const raw =
    data.kind === "markdown"
      ? data.text
      : data.kind === "note"
        ? data.plainText
        : isSpaceWebsitePayload(data)
          ? (data.description ?? "")
          : "";
  if (!raw.trim()) return undefined;
  const cleaned = raw
    .replace(/^#+\s*/gmu, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, "$1")
    .replace(/[`*_~>]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  if (!cleaned) return undefined;
  return cleaned.length > EXCERPT_MAX_CHARS ? `${cleaned.slice(0, EXCERPT_MAX_CHARS)}…` : cleaned;
}

/**
 * Projects related content and knowledge relations for the active primary reading node into
 * a compact, scrollable tactile deck floating along the canvas margin.
 */
export function useReaderContextRail(nodeId: MaybeRefOrGetter<string | undefined>) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const { activeSpaceId, nodes, relations } = storeToRefs(store);

  const resolvedNodeId = computed(() => toValue(nodeId));
  const activeTab = shallowRef<ReaderContextRailTab>("related");
  const collapsed = shallowRef(false);

  const { query } = useRelatedContent(activeSpaceId, resolvedNodeId);
  const nodeById = computed(() => new Map(nodes.value.map((node) => [node.id, node])));

  function buildItem(
    id: string,
    neighbor: SpaceCanvasNode,
    relationLabel: string | undefined,
    direction: ReaderContextRailItem["direction"],
  ): ReaderContextRailItem {
    const data = neighbor.data;
    const thumbnail = spaceCanvasOverviewSource(data);
    const variant = resolvePreviewVariant(data, Boolean(thumbnail));
    const durationLabel =
      isSpaceMediaPayload(data) && data.durationSeconds
        ? formatDurationMs(data.durationSeconds * 1000)
        : undefined;
    return {
      id,
      node: neighbor,
      variant,
      title: data.title,
      kind: data.kind,
      thumbnail,
      aspectRatio: resolveImageAspectRatio(data),
      durationLabel,
      domainLabel: resolveDomainLabel(data),
      excerpt: variant === "document" && !thumbnail ? resolveExcerpt(data) : undefined,
      relationLabel,
      direction,
    };
  }

  const relationItems = computed<readonly ReaderContextRailItem[]>(() => {
    const id = resolvedNodeId.value;
    if (!id) return [];
    const seen = new Set<string>();
    const result: ReaderContextRailItem[] = [];
    for (const relation of relations.value) {
      const isOutgoing = relation.sourceId === id;
      const isIncoming = relation.targetId === id;
      if (!isOutgoing && !isIncoming) continue;
      const neighborId = isOutgoing ? relation.targetId : relation.sourceId;
      if (neighborId === id || seen.has(neighborId)) continue;
      const neighbor = nodeById.value.get(neighborId);
      if (!neighbor) continue;
      seen.add(neighborId);
      const direction = isSymmetricRelationKind(relation.kind)
        ? "symmetric"
        : isOutgoing
          ? "outgoing"
          : "incoming";
      result.push(buildItem(relation.id, neighbor, relationKindLabel(relation.kind), direction));
    }
    return result;
  });

  const relationLabelByNodeId = computed(
    () => new Map(relationItems.value.map((item) => [item.node.id, item.relationLabel])),
  );

  const relatedItems = computed<readonly ReaderContextRailItem[]>(() => {
    const id = resolvedNodeId.value;
    if (!id) return [];
    return (query.data.value?.items ?? []).flatMap((entry) => {
      if (entry.nodeId === id) return [];
      const neighbor = nodeById.value.get(entry.nodeId);
      if (!neighbor) return [];
      return [buildItem(entry.nodeId, neighbor, relationLabelByNodeId.value.get(entry.nodeId), undefined)];
    });
  });

  const totalCount = computed(() => relatedItems.value.length + relationItems.value.length);
  const hasAny = computed(() => totalCount.value > 0);
  const currentItems = computed(() =>
    activeTab.value === "related" ? relatedItems.value : relationItems.value,
  );
  const peekItems = computed(() => currentItems.value.slice(0, COLLAPSED_PEEK_COUNT));

  watch(
    [() => relatedItems.value.length, () => relationItems.value.length],
    ([relatedCount, relationCount]) => {
      if (activeTab.value === "related" && relatedCount === 0 && relationCount > 0) {
        activeTab.value = "relations";
      } else if (activeTab.value === "relations" && relationCount === 0 && relatedCount > 0) {
        activeTab.value = "related";
      }
    },
    { immediate: true },
  );

  function relationKindLabel(kind: SpaceRelationKind): string {
    return t(`spaces.knowledge.relations.kinds.${kind}`);
  }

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
    activeTab,
    collapsed,
    relatedItems,
    relationItems,
    currentItems,
    peekItems,
    totalCount,
    hasAny,
    openItem,
    locateItem,
  };
}
