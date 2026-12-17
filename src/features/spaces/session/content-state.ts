import { useCached } from "@vueuse/core";
import { isEqual } from "es-toolkit";
import { computed, ref, shallowRef } from "vue";

import type { CanvasViewport } from "../canvas/core/contracts/canvas-editor-port";
import { buildUniqueWikiLinkTitleIndex } from "../model/knowledge/wikilink-target";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceRelation } from "../model/relations/relation";
import type { SpaceScene } from "../model/scenes/scene";
import type { Space, SpaceLibraryScope } from "../model/space";
import type { SpaceEditSnapshot } from "../model/structure/schema/edit-snapshot";

export function createSpaceContentState() {
  const spaces = ref<Space[]>([]);
  const draftSpace = ref<Space>();
  const nodes = shallowRef<SpaceCanvasNode[]>([]);
  const nodeById = computed(() => new Map(nodes.value.map((node) => [node.id, node])));
  const uniqueNodeByTitleNorm = computed(() => buildUniqueWikiLinkTitleIndex(nodes.value));
  const resolvedTitleSet = useCached(
    computed<ReadonlySet<string>>(() => new Set(uniqueNodeByTitleNorm.value.keys())),
    isEqual,
    { flush: "sync", deepRefs: false },
  );
  const editSnapshot = shallowRef<SpaceEditSnapshot>({
    editRevision: 0,
    structure: [],
    layouts: [],
    relationStyles: [],
  });
  const groupScopePath = shallowRef<string[]>([]);
  const scenes = shallowRef<SpaceScene[]>([]);
  const relations = shallowRef<SpaceRelation[]>([]);
  const canvasViewState = shallowRef<CanvasViewport | null | undefined>();
  const sessionRevision = shallowRef<string | undefined>();
  const ready = ref(false);
  const loading = ref(false);
  const libraryScope = ref<SpaceLibraryScope>("all");
  const libraryLayout = ref<"grid" | "list">("grid");
  const libraryQuery = ref("");
  const librarySearchNonce = ref(0);

  return {
    spaces,
    draftSpace,
    nodes,
    nodeById,
    uniqueNodeByTitleNorm,
    resolvedTitleSet,
    editSnapshot,
    groupScopePath,
    scenes,
    relations,
    canvasViewState,
    sessionRevision,
    ready,
    loading,
    libraryScope,
    libraryLayout,
    libraryQuery,
    librarySearchNonce,
  };
}
