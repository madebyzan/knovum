import { computed, shallowRef, watch, type ComputedRef } from "vue";

import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { searchMatchKey, type KnowledgeSearchItem, type UnifiedSearchMatch } from "./search-match";
import {
  resolveSearchNodePreview,
  resolveSearchStructurePreview,
  type SearchDefaultNodePreview,
  type SearchPreviewTarget,
  type SearchSpaceSnapshot,
} from "./search-preview-context";

interface SearchPreviewOptions {
  hasQuery: ComputedRef<boolean>;
  visibleMatches: ComputedRef<readonly UnifiedSearchMatch[]>;
  defaultNodes: ComputedRef<readonly SpaceCanvasNode[]>;
  activeSnapshot: ComputedRef<SearchSpaceSnapshot>;
  resolveSnapshot: (spaceId: string | undefined) => SearchSpaceSnapshot | undefined;
}

function siblingNodeKey(spaceId: string | undefined, nodeId: string): string {
  return `${spaceId ?? ""}:${nodeId}`;
}

/**
 * Tracks active preview selection with O(1) lookup maps, supports default canvas node previewing,
 * and preserves user focus stability when Phase 2 semantic recalls arrive.
 */
export function useSearchPreview(options: SearchPreviewOptions) {
  const highlightedKey = shallowRef<string | null>(null);
  const activePreviewHitIndex = shallowRef(0);

  const matchByKey = computed<ReadonlyMap<string, UnifiedSearchMatch>>(() => {
    const map = new Map<string, UnifiedSearchMatch>();
    for (const item of options.visibleMatches.value) map.set(searchMatchKey(item), item);
    return map;
  });

  const siblingHitsByNodeKey = computed<ReadonlyMap<string, readonly KnowledgeSearchItem[]>>(() => {
    const grouped = new Map<string, KnowledgeSearchItem[]>();
    for (const item of options.visibleMatches.value) {
      if (item.kind !== "content") continue;
      const key = siblingNodeKey(item.spaceId, item.nodeId);
      const list = grouped.get(key);
      if (list) list.push(item);
      else grouped.set(key, [item]);
    }
    return grouped;
  });

  watch(
    [options.hasQuery, options.visibleMatches, options.defaultNodes],
    ([hasQuery, items, defaults]) => {
      if (hasQuery) {
        if (items.length === 0) {
          highlightedKey.value = null;
          return;
        }
        if (highlightedKey.value === null || !matchByKey.value.has(highlightedKey.value)) {
          highlightedKey.value = searchMatchKey(items[0]!);
          activePreviewHitIndex.value = 0;
        }
        return;
      }
      if (defaults.length === 0) {
        highlightedKey.value = null;
        return;
      }
      const stillDefault =
        highlightedKey.value !== null && defaults.some((node) => `node:${node.id}` === highlightedKey.value);
      if (!stillDefault) {
        highlightedKey.value = `node:${defaults[0]!.id}`;
        activePreviewHitIndex.value = 0;
      }
    },
    { immediate: true },
  );

  function highlightMatchByKey(key: string | null) {
    if (highlightedKey.value === key) return;
    highlightedKey.value = key;
    activePreviewHitIndex.value = 0;
  }

  function resetPreview() {
    highlightedKey.value = null;
    activePreviewHitIndex.value = 0;
  }

  const highlightedPreview = computed<SearchPreviewTarget | null>(() => {
    const key = highlightedKey.value;
    if (!key || key.startsWith("node:")) return null;
    const match = matchByKey.value.get(key);
    if (!match) return null;
    const snapshot = options.resolveSnapshot(match.spaceId);
    if (match.kind === "structure") {
      return {
        match,
        siblingHits: [],
        nodePreview: null,
        structurePreview: resolveSearchStructurePreview(match, snapshot),
      };
    }
    const siblingHits = siblingHitsByNodeKey.value.get(siblingNodeKey(match.spaceId, match.nodeId)) ?? [
      match,
    ];
    const activeHit = siblingHits[activePreviewHitIndex.value] ?? match;
    const node = snapshot?.nodeById.get(match.nodeId);
    const relationCount = snapshot?.relationCountByNodeId.get(match.nodeId) ?? 0;
    return {
      match: activeHit,
      siblingHits,
      nodePreview: resolveSearchNodePreview(node, relationCount),
      structurePreview: null,
    };
  });

  const highlightedDefaultNode = computed<SearchDefaultNodePreview | null>(() => {
    const key = highlightedKey.value;
    if (!key?.startsWith("node:")) return null;
    const nodeId = key.slice(5);
    const snapshot = options.activeSnapshot.value;
    const node = snapshot.nodeById.get(nodeId);
    const nodePreview = resolveSearchNodePreview(node, snapshot.relationCountByNodeId.get(nodeId) ?? 0);
    return node && nodePreview ? { node, nodePreview } : null;
  });

  function stepPreviewHit(delta: -1 | 1) {
    const count = highlightedPreview.value?.siblingHits.length ?? 0;
    if (count <= 1) return;
    activePreviewHitIndex.value = (activePreviewHitIndex.value + delta + count) % count;
  }

  return {
    highlightedKey,
    highlightedPreview,
    highlightedDefaultNode,
    activePreviewHitIndex,
    highlightMatchByKey,
    stepPreviewHit,
    resetPreview,
  };
}
