import { computed, toValue, type MaybeRefOrGetter } from "vue";

import { internalLineageRelationIds, lineageRelationIds } from "../../../model/relations/lineage";
import type { SpaceRelation } from "../../../model/relations/relation";
import type { StructureIndex } from "../../../model/structure/structure-index";
import { contentNodeIdsWithin } from "../../../model/structure/structure-queries";

interface RevealedLineageOptions {
  relations: () => readonly SpaceRelation[];
  focusNodeIds: () => readonly string[];
  nodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
  structureNodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
  structureIndex: MaybeRefOrGetter<StructureIndex>;
}

/**
 * Direct lineage relations for a single selected content node, plus internal lineage edges linking
 * nodes inside an active multi-node focus set. Lineage lines stay hidden at rest and during
 * multi-selection (marquee or multi-node groups/sections), where bulk layout and organization take
 * precedence over per-node lineage inspection.
 */
export function useRevealedLineage(options: RevealedLineageOptions) {
  return computed(() => {
    const index = toValue(options.structureIndex);
    // The selection is reconciled with the structure after it changes, so read what still exists.
    const roots = [...toValue(options.structureNodeIds)].filter((id) => index.structureById.has(id));
    const contentIds = new Set([...toValue(options.nodeIds), ...contentNodeIdsWithin(roots, index)]);
    const relations = options.relations();
    const revealed =
      contentIds.size === 1 ? new Set(lineageRelationIds(relations, [...contentIds])) : new Set<string>();
    const focusIds = options.focusNodeIds();
    if (focusIds.length > 1) {
      for (const id of internalLineageRelationIds(relations, focusIds)) revealed.add(id);
    }
    return revealed;
  });
}
