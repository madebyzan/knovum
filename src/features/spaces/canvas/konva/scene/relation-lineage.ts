import type { SpaceRelation } from "../../../model/relations/relation";

/**
 * Lineage is the history a derivation records: one `derives-from` relation from each output to
 * the content it was made from. It explains where content came from rather than stating what it
 * means, and a single source can carry many outputs, so the canvas draws it on demand instead of
 * at rest.
 */
export function isLineageRelation(relation: Pick<SpaceRelation, "kind">) {
  return relation.kind === "derives-from";
}

/**
 * The direct lineage relations for `nodeIds`: each node's immediate sources (what it derives from)
 * and immediate outputs (what derives directly from it).
 *
 * Stopping at one hop matches the derived-output badge count on each node and prevents multi-source
 * or high-fan-out derivation graphs from flooding the canvas with ancestor/descendant chains on a
 * routine selection. Users can trace further upstream or downstream by selecting the connected node.
 */
export function lineageRelationIds(
  relations: readonly SpaceRelation[],
  nodeIds: Iterable<string>,
): ReadonlySet<string> {
  const selected = new Set(nodeIds);
  if (selected.size === 0) return new Set();
  const revealed = new Set<string>();
  for (const relation of relations) {
    if (!isLineageRelation(relation)) continue;
    if (selected.has(relation.sourceId) || selected.has(relation.targetId)) {
      revealed.add(relation.id);
    }
  }
  return revealed;
}

/** Lineage relations connecting two nodes that are both within `nodeIds` (e.g. a focused subgraph). */
export function internalLineageRelationIds(
  relations: readonly SpaceRelation[],
  nodeIds: Iterable<string>,
): ReadonlySet<string> {
  const included = new Set(nodeIds);
  if (included.size < 2) return new Set();
  const revealed = new Set<string>();
  for (const relation of relations) {
    if (!isLineageRelation(relation)) continue;
    if (included.has(relation.sourceId) && included.has(relation.targetId)) {
      revealed.add(relation.id);
    }
  }
  return revealed;
}

/** How many distinct outputs derive directly from each node. */
export function derivedOutputCounts(relations: readonly SpaceRelation[]): ReadonlyMap<string, number> {
  const outputsBySource = new Map<string, Set<string>>();
  for (const relation of relations) {
    if (!isLineageRelation(relation)) continue;
    const outputs = outputsBySource.get(relation.targetId) ?? new Set<string>();
    outputs.add(relation.sourceId);
    outputsBySource.set(relation.targetId, outputs);
  }
  return new Map([...outputsBySource].map(([source, outputs]) => [source, outputs.size]));
}
