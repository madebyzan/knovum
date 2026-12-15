import { useQuery } from "@tanstack/vue-query";
import { refDebounced } from "@vueuse/core";
import { take } from "es-toolkit";
import { computed, ref, shallowRef, watch, type Ref } from "vue";

import { revealContentNode, revealStructureNode } from "../canvas/host/structure-navigation";
import { useContextDock } from "../canvas/host/use-context-dock";
import type { KnowledgeSearchResponse } from "../model/knowledge/schema/search-response";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { useSpaceStore } from "../session/space-store";
import { searchGlobalKnowledge, searchGlobalStructure } from "./global-search";
import { countSearchCategories, filterSearchMatches, type SearchCategory } from "./search-category";
import type {
  KnowledgeSearchItem,
  SearchScope,
  StructureSearchMatch,
  UnifiedSearchMatch,
} from "./search-match";
import { buildNodeThumbnailMap } from "./search-preview-context";
import { mergeTwoPhaseMatches } from "./two-phase-merge";
import { useSearchPreview } from "./use-search-preview";
import { useSemanticSearch } from "./use-semantic-search";

const SEARCH_DEBOUNCE_MS = 140;

export function useUnifiedSearch(open: Ref<boolean>, initialScope: SearchScope) {
  const store = useSpaceStore();
  const dock = useContextDock();

  const canToggleScope = computed(() => Boolean(store.activeSpaceId));
  const scope = shallowRef<SearchScope>(
    initialScope === "space" && !store.activeSpaceId ? "global" : initialScope,
  );
  const semanticSearch = useSemanticSearch(open, scope);

  const query = ref("");
  const category = shallowRef<SearchCategory>("all");
  const debouncedQuery = refDebounced(query, SEARCH_DEBOUNCE_MS);
  const trimmed = computed(() => debouncedQuery.value.trim());
  const pendingDebounce = computed(() => query.value.trim() !== trimmed.value);

  const lexicalQuery = useQuery(
    computed(() => ({
      queryKey: [
        "spaces",
        scope.value === "space" ? store.activeSpaceId : "global",
        "search-lexical",
        trimmed.value,
      ],
      queryFn: ({ signal }: { signal: AbortSignal }): Promise<KnowledgeSearchResponse> =>
        scope.value === "space"
          ? store.search(trimmed.value, false, signal)
          : searchGlobalKnowledge(trimmed.value, { semantic: false, signal }),
      enabled: open.value && Boolean(trimmed.value),
      staleTime: 30_000,
    })),
  );

  const globalStructureQuery = useQuery(
    computed(() => ({
      queryKey: ["spaces", "global", "search-structure", trimmed.value],
      queryFn: () => searchGlobalStructure(trimmed.value),
      enabled: open.value && scope.value === "global" && Boolean(trimmed.value),
      staleTime: 30_000,
    })),
  );

  const hybridQuery = useQuery(
    computed(() => ({
      queryKey: [
        "spaces",
        scope.value === "space" ? store.activeSpaceId : "global",
        "search-hybrid",
        trimmed.value,
      ],
      queryFn: ({ signal }: { signal: AbortSignal }): Promise<KnowledgeSearchResponse> =>
        scope.value === "space"
          ? store.search(trimmed.value, true, signal)
          : searchGlobalKnowledge(trimmed.value, { semantic: true, signal }),
      enabled: open.value && Boolean(trimmed.value) && semanticSearch.active.value,
      staleTime: 30_000,
    })),
  );

  const localStructureMatches = computed<StructureSearchMatch[]>(() => {
    if (scope.value !== "space" || !trimmed.value) return [];
    const term = trimmed.value.toLocaleLowerCase();
    return store.editSnapshot.structure
      .flatMap((node) =>
        node.kind !== "content" && node.title.toLocaleLowerCase().includes(term)
          ? [{ kind: "structure" as const, structureNodeId: node.id, nodeKind: node.kind, title: node.title }]
          : [],
      )
      .slice(0, 20);
  });

  const structureMatches = computed<readonly StructureSearchMatch[]>(() =>
    !trimmed.value
      ? []
      : scope.value === "space"
        ? localStructureMatches.value
        : (globalStructureQuery.data.value ?? []),
  );

  const mergedKnowledge = computed(() => {
    if (!trimmed.value) return { directMatches: [], semanticMatches: [] };
    const lexical = lexicalQuery.data.value?.matches ?? [];
    const hybrid = semanticSearch.active.value ? hybridQuery.data.value?.matches : undefined;
    return mergeTwoPhaseMatches(lexical, hybrid);
  });

  const allDirectMatches = computed<UnifiedSearchMatch[]>(() => [
    ...structureMatches.value,
    ...mergedKnowledge.value.directMatches,
  ]);
  const allSemanticMatches = computed<readonly KnowledgeSearchItem[]>(
    () => mergedKnowledge.value.semanticMatches,
  );
  const categoryCounts = computed(() =>
    countSearchCategories([...allDirectMatches.value, ...allSemanticMatches.value]),
  );
  const directMatches = computed(() => filterSearchMatches(allDirectMatches.value, category.value));
  const semanticMatches = computed(() => filterSearchMatches(allSemanticMatches.value, category.value));
  const visibleMatches = computed<UnifiedSearchMatch[]>(() => [
    ...directMatches.value,
    ...semanticMatches.value,
  ]);

  const defaultNodes = computed(() => (scope.value === "space" ? take(store.nodes, 10) : []));
  const nodeById = computed(() => {
    const map = new Map<string, SpaceCanvasNode>();
    for (const node of store.nodes) map.set(node.id, node);
    return map;
  });
  const thumbnailByNodeId = computed(() => buildNodeThumbnailMap(store.nodes));

  const preview = useSearchPreview({
    hasQuery: computed(() => Boolean(query.value.trim())),
    visibleMatches,
    defaultNodes,
    activeSpaceId: computed(() => store.activeSpaceId),
    nodeById,
    relations: computed(() => store.relations),
    structure: computed(() => store.editSnapshot.structure),
  });

  watch(open, (isOpen) => {
    if (!isOpen) return;
    query.value = "";
    category.value = "all";
    preview.resetPreview();
    scope.value = initialScope === "space" && !store.activeSpaceId ? "global" : initialScope;
  });

  watch(trimmed, (value) => {
    if (!value) category.value = "all";
  });

  function setScope(next: SearchScope) {
    if ((next === "space" && !store.activeSpaceId) || scope.value === next) return;
    scope.value = next;
    category.value = "all";
    preview.resetPreview();
  }

  function toggleScope() {
    if (canToggleScope.value) setScope(scope.value === "space" ? "global" : "space");
  }

  const lexicalPending = computed(
    () =>
      Boolean(query.value.trim()) &&
      (pendingDebounce.value ||
        lexicalQuery.isFetching.value ||
        (scope.value === "global" && globalStructureQuery.isFetching.value)),
  );
  const semanticPending = computed(
    () =>
      Boolean(query.value.trim()) &&
      semanticSearch.active.value &&
      (pendingDebounce.value || hybridQuery.isFetching.value),
  );
  const lexicalFailed = computed(() => Boolean(trimmed.value) && lexicalQuery.isError.value);
  const semanticFailed = computed(
    () =>
      Boolean(trimmed.value) &&
      semanticSearch.active.value &&
      hybridQuery.isError.value &&
      !lexicalQuery.isError.value,
  );
  const holdingEmptyForSemantic = computed(
    () =>
      Boolean(trimmed.value) &&
      !lexicalPending.value &&
      !lexicalFailed.value &&
      directMatches.value.length === 0 &&
      semanticMatches.value.length === 0 &&
      semanticPending.value,
  );
  const showEmptyState = computed(
    () =>
      Boolean(trimmed.value) &&
      !lexicalPending.value &&
      !semanticPending.value &&
      !lexicalFailed.value &&
      directMatches.value.length === 0 &&
      semanticMatches.value.length === 0,
  );

  async function selectMatch(match: UnifiedSearchMatch | undefined) {
    if (!match) return;
    open.value = false;
    if (match.spaceId && (store.activeSpaceId !== match.spaceId || store.surface.kind !== "canvas")) {
      await store.openSpace(match.spaceId);
    }
    if (match.kind === "structure") {
      await revealStructureNode(match.structureNodeId);
      return;
    }
    await revealContentNode(match.nodeId);
    dock.openSource({
      nodeId: match.nodeId,
      nodeTitle: match.nodeTitle,
      chunkId: match.chunkId,
      locator: match.locator,
      text: match.text,
    });
  }

  async function selectDefaultNode(nodeId: string) {
    const node = nodeById.value.get(nodeId);
    if (!node) return;
    open.value = false;
    await revealContentNode(node.id);
  }

  function retry() {
    void lexicalQuery.refetch();
    if (scope.value === "global") void globalStructureQuery.refetch();
    if (semanticSearch.active.value) void hybridQuery.refetch();
  }

  return {
    scope,
    canToggleScope,
    setScope,
    toggleScope,
    query,
    trimmed,
    category,
    categoryCounts,
    semanticSearch,
    directMatches,
    semanticMatches,
    defaultNodes,
    thumbnailByNodeId,
    lexicalPending,
    semanticPending,
    lexicalFailed,
    semanticFailed,
    holdingEmptyForSemantic,
    showEmptyState,
    ...preview,
    selectMatch,
    selectDefaultNode,
    retry,
  };
}
