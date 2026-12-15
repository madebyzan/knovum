import { computed, shallowRef, watch, type ComputedRef } from "vue";

import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceRelation } from "../model/relations/relation";
import type { StructureNode } from "../model/structure/schema/structure";
import { searchMatchKey, type UnifiedSearchMatch } from "./search-match";
import {
  collectSiblingNodeHits,
  resolveNodeVisualContext,
  resolveStructureSpatialContext,
  type DefaultNodePreviewTarget,
  type SearchPreviewTarget,
} from "./search-preview-context";

interface SearchPreviewOptions {
  hasQuery: ComputedRef<boolean>;
  visibleMatches: ComputedRef<readonly UnifiedSearchMatch[]>;
  defaultNodes: ComputedRef<readonly SpaceCanvasNode[]>;
  activeSpaceId: ComputedRef<string | undefined>;
  nodeById: ComputedRef<ReadonlyMap<string, SpaceCanvasNode>>;
  relations: ComputedRef<readonly SpaceRelation[]>;
  structure: ComputedRef<readonly StructureNode[]>;
}

/**
 * Tracks the active preview highlight without stealing focus when Phase 2 semantic recalls arrive,
 * supports default canvas node previewing before a query is entered, and steps through repeated hits.
 */
export function useSearchPreview(options: SearchPreviewOptions) {
  const highlightedKey = shallowRef<string | null>(null);
  const activePreviewHitIndex = shallowRef(0);

  watch(
    [options.hasQuery, options.visibleMatches, options.defaultNodes],
    ([hasQuery, items, defaults]) => {
      if (hasQuery) {
        if (items.length === 0) {
          highlightedKey.value = null;
          return;
        }
        const stillPresent =
          highlightedKey.value !== null &&
          items.some((item) => searchMatchKey(item) === highlightedKey.value);
        if (!stillPresent) {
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
    const match = options.visibleMatches.value.find((item) => searchMatchKey(item) === key);
    if (!match) return null;
    const belongsToActiveSpace = !match.spaceId || match.spaceId === options.activeSpaceId.value;
    if (match.kind === "structure") {
      return {
        match,
        siblingHits: [],
        nodeContext: null,
        spatialContext: belongsToActiveSpace
          ? resolveStructureSpatialContext(match, options.structure.value, options.nodeById.value)
          : null,
      };
    }
    const siblingHits = collectSiblingNodeHits(match, options.visibleMatches.value);
    const activeHit = siblingHits[activePreviewHitIndex.value] ?? match;
    return {
      match: activeHit,
      siblingHits,
      nodeContext: belongsToActiveSpace
        ? resolveNodeVisualContext(options.nodeById.value.get(match.nodeId), options.relations.value)
        : null,
      spatialContext: null,
    };
  });

  const highlightedDefaultNode = computed<DefaultNodePreviewTarget | null>(() => {
    const key = highlightedKey.value;
    if (!key?.startsWith("node:")) return null;
    const node = options.nodeById.value.get(key.slice(5));
    if (!node) return null;
    const nodeContext = resolveNodeVisualContext(node, options.relations.value);
    return nodeContext ? { node, nodeContext } : null;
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
