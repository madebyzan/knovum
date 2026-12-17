import { groupBy, keyBy } from "es-toolkit";
import { computed, shallowRef, watch, type ComputedRef } from "vue";

import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { searchMatchKey, type ContentSearchMatch, type UnifiedSearchMatch } from "./search-match";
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
 * Tracks active preview selection with O(1) lookup maps, keeps sibling hit stepping aligned with
 * the highlighted list row, and preserves user focus stability when Phase 2 semantic recalls arrive.
 */
export function useSearchPreview(options: SearchPreviewOptions) {
  const highlightedKey = shallowRef<string | null>(null);
  const activePreviewHitIndex = shallowRef(0);

  const matchByKey = computed<Readonly<Record<string, UnifiedSearchMatch>>>(() =>
    keyBy(options.visibleMatches.value, searchMatchKey),
  );

  const siblingHitsByNodeKey = computed<Readonly<Record<string, readonly ContentSearchMatch[]>>>(() => {
    const contentMatches = options.visibleMatches.value.filter(
      (match): match is ContentSearchMatch => match.kind === "content",
    );
    return groupBy(contentMatches, (match) => siblingNodeKey(match.spaceId, match.nodeId));
  });

  function hitIndexForKey(key: string | null): number {
    if (!key || key.startsWith("node:")) return 0;
    const match = matchByKey.value[key];
    if (!match || match.kind !== "content") return 0;
    const siblings = siblingHitsByNodeKey.value[siblingNodeKey(match.spaceId, match.nodeId)];
    if (!siblings) return 0;
    const index = siblings.findIndex((hit) => searchMatchKey(hit) === key);
    return index >= 0 ? index : 0;
  }

  watch(
    [options.hasQuery, options.visibleMatches, options.defaultNodes],
    ([hasQuery, matches, defaults]) => {
      if (hasQuery) {
        if (matches.length === 0) {
          highlightedKey.value = null;
          activePreviewHitIndex.value = 0;
          return;
        }
        if (highlightedKey.value === null || !(highlightedKey.value in matchByKey.value)) {
          const nextKey = searchMatchKey(matches[0]!);
          highlightedKey.value = nextKey;
          activePreviewHitIndex.value = hitIndexForKey(nextKey);
        }
        return;
      }
      if (defaults.length === 0) {
        highlightedKey.value = null;
        activePreviewHitIndex.value = 0;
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

  function highlightTarget(key: string | null) {
    if (highlightedKey.value === key) return;
    highlightedKey.value = key;
    activePreviewHitIndex.value = hitIndexForKey(key);
  }

  function resetPreview() {
    highlightedKey.value = null;
    activePreviewHitIndex.value = 0;
  }

  const highlightedPreview = computed<SearchPreviewTarget | null>(() => {
    const key = highlightedKey.value;
    if (!key || key.startsWith("node:")) return null;
    const match = matchByKey.value[key];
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
    const siblingHits = siblingHitsByNodeKey.value[siblingNodeKey(match.spaceId, match.nodeId)] ?? [match];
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
    highlightTarget,
    stepPreviewHit,
    resetPreview,
  };
}
