import { computed, type Ref } from "vue";

import { internalLineageRelationIds, lineageRelationIds } from "../../../model/relations/lineage";
import type { SpaceRelation } from "../../../model/relations/relation";
import type { StructureIndex } from "../../../model/structure/structure-index";
import { contentNodeIdsWithin } from "../../../model/structure/structure-queries";

interface RevealedLineageOptions {
  relations: () => readonly SpaceRelation[];
  focusNodeIds: () => readonly string[];
  nodeIds: Readonly<Ref<ReadonlySet<string>>>;
  structureNodeIds: Readonly<Ref<ReadonlySet<string>>>;
  structureIndex: Readonly<Ref<StructureIndex>>;
}

/**
 * The direct lineage relations for the selection, plus lineage edges linking nodes inside an
 * active focus set. Lineage lines stay hidden at rest and selecting content reveals its immediate
 * sources and outputs; a selected group or section reveals direct lineage for the content inside
 * it, since pressing grouped content selects its group.
 */
export function useRevealedLineage(options: RevealedLineageOptions) {
  return computed(() => {
    const index = options.structureIndex.value;
    // The selection is reconciled with the structure after it changes, so read what still exists.
    const roots = [...options.structureNodeIds.value].filter((id) => index.structureById.has(id));
    const contentIds = [...options.nodeIds.value, ...contentNodeIdsWithin(roots, index)];
    const relations = options.relations();
    const revealed = new Set(lineageRelationIds(relations, contentIds));
    const focusIds = options.focusNodeIds();
    if (focusIds.length > 1) {
      for (const id of internalLineageRelationIds(relations, focusIds)) revealed.add(id);
    }
    return revealed;
  });
}
