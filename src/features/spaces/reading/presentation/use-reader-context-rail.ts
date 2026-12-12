import { camelCase } from "es-toolkit";
import { storeToRefs } from "pinia";
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import { useRelatedContent } from "../../knowledge/queries/use-related-content";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceNodeKind } from "../../model/nodes/node-payload";
import { isSymmetricRelationKind, type SpaceRelationKind } from "../../model/relations/relation";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import {
  buildSourceReaderLocator,
  classifyReadableSource,
  defaultSourceLocation,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";

export type ReaderContextRailTab = "related" | "relations";

export interface ReaderContextRailItem {
  readonly id: string;
  readonly node: SpaceCanvasNode;
  readonly title: string;
  readonly kind: SpaceNodeKind;
  readonly kindLabel: string;
  readonly thumbnail: string | undefined;
  readonly relationLabel: string | undefined;
  readonly direction: "incoming" | "outgoing" | "symmetric" | undefined;
}

/**
 * Projects related content and knowledge relations for the active primary reading node into
 * a lightweight vertical card rail floating along the canvas margin.
 */
export function useReaderContextRail(nodeId: MaybeRefOrGetter<string | undefined>) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const { activeSpaceId, nodes, relations } = storeToRefs(store);

  const resolvedNodeId = computed(() => toValue(nodeId));
  const activeTab = shallowRef<ReaderContextRailTab>("related");
  const collapsed = shallowRef(false);
  const expanded = shallowRef(false);

  const { query } = useRelatedContent(activeSpaceId, resolvedNodeId);
  const nodeById = computed(() => new Map(nodes.value.map((node) => [node.id, node])));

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
      result.push({
        id: relation.id,
        node: neighbor,
        title: neighbor.data.title,
        kind: neighbor.data.kind,
        kindLabel: t(`spaces.nodeTypes.${camelCase(neighbor.data.kind)}`),
        thumbnail: spaceCanvasOverviewSource(neighbor.data),
        relationLabel: relationKindLabel(relation.kind),
        direction,
      });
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
      return [
        {
          id: entry.nodeId,
          node: neighbor,
          title: neighbor.data.title,
          kind: neighbor.data.kind,
          kindLabel: t(`spaces.nodeTypes.${camelCase(neighbor.data.kind)}`),
          thumbnail: spaceCanvasOverviewSource(neighbor.data),
          relationLabel: relationLabelByNodeId.value.get(entry.nodeId),
          direction: undefined,
        },
      ];
    });
  });

  const totalCount = computed(() => relatedItems.value.length + relationItems.value.length);
  const hasAny = computed(() => totalCount.value > 0);
  const currentItems = computed(() =>
    activeTab.value === "related" ? relatedItems.value : relationItems.value,
  );

  watch(resolvedNodeId, () => {
    expanded.value = false;
  });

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
    expanded,
    relatedItems,
    relationItems,
    currentItems,
    totalCount,
    hasAny,
    openItem,
    locateItem,
  };
}
