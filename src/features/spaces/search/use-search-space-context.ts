import { useQueries } from "@tanstack/vue-query";
import { compact, take, uniq } from "es-toolkit";
import { computed, type ComputedRef, type Ref } from "vue";

import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceRelation } from "../model/relations/relation";
import type { StructureNode } from "../model/structure/schema/structure";
import { loadSpaceSessionProjection } from "../session/space-projection";
import type { UnifiedSearchMatch } from "./search-match";
import { buildSearchSpaceSnapshot, type SearchSpaceSnapshot } from "./search-preview-context";

const REMOTE_SPACE_SNAPSHOT_STALE_MS = 60_000;
const MAX_PREFETCHED_SPACES = 12;

interface SearchSpaceContextOptions {
  open: Ref<boolean>;
  activeSpaceId: ComputedRef<string | undefined>;
  activeNodes: ComputedRef<readonly SpaceCanvasNode[]>;
  activeRelations: ComputedRef<readonly SpaceRelation[]>;
  activeStructure: ComputedRef<readonly StructureNode[]>;
  visibleMatches: ComputedRef<readonly UnifiedSearchMatch[]>;
}

/**
 * Provides O(1) node, thumbnail, relation-count, and structure lookups across both the active Space
 * (zero IPC) and remote Spaces matched during global search (cached via TanStack Query).
 */
export function useSearchSpaceContext(options: SearchSpaceContextOptions) {
  const activeSnapshot = computed<SearchSpaceSnapshot>(() =>
    buildSearchSpaceSnapshot(
      options.activeNodes.value,
      options.activeRelations.value,
      options.activeStructure.value,
    ),
  );

  const remoteSpaceIds = computed<readonly string[]>(() => {
    if (!options.open.value) return [];
    const activeId = options.activeSpaceId.value;
    const candidates = compact(
      options.visibleMatches.value.map((match) =>
        match.spaceId && match.spaceId !== activeId ? match.spaceId : undefined,
      ),
    );
    return take(uniq(candidates), MAX_PREFETCHED_SPACES);
  });

  const remoteQueries = useQueries({
    queries: computed(() =>
      remoteSpaceIds.value.map((spaceId) => ({
        queryKey: ["spaces", "search-space-snapshot", spaceId] as const,
        queryFn: async (): Promise<SearchSpaceSnapshot> => {
          const projection = await loadSpaceSessionProjection(spaceId);
          return buildSearchSpaceSnapshot(
            projection.nodes,
            projection.relations,
            projection.editSnapshot.structure,
          );
        },
        enabled: options.open.value,
        staleTime: REMOTE_SPACE_SNAPSHOT_STALE_MS,
      })),
    ),
  });

  const remoteSnapshotBySpaceId = computed<ReadonlyMap<string, SearchSpaceSnapshot>>(() => {
    const map = new Map<string, SearchSpaceSnapshot>();
    const ids = remoteSpaceIds.value;
    const results = remoteQueries.value;
    for (let index = 0; index < ids.length; index += 1) {
      const snapshot = results[index]?.data;
      if (snapshot) map.set(ids[index]!, snapshot);
    }
    return map;
  });

  function resolveSnapshot(spaceId: string | undefined): SearchSpaceSnapshot | undefined {
    if (!spaceId || spaceId === options.activeSpaceId.value) return activeSnapshot.value;
    return remoteSnapshotBySpaceId.value.get(spaceId);
  }

  function resolveThumbnail(spaceId: string | undefined, nodeId: string): string | undefined {
    return resolveSnapshot(spaceId)?.thumbnailByNodeId.get(nodeId);
  }

  return {
    activeSnapshot,
    resolveSnapshot,
    resolveThumbnail,
  };
}
