import type { SpaceRelation } from "../../../model/relations/relation";

/**
 * Lineage is the history a derivation records: one `derives-from` relation from each output to
 * the content it was made from.
 */
export function isLineageRelation(relation: Pick<SpaceRelation, "kind">) {
  return relation.kind === "derives-from";
}

/**
 * High-fan-out structural relations that explain provenance or inline citations rather than
 * explicit canvas argument links (`derives-from` lineage and auto-synced `[[WikiLink]]`
 * references). The canvas hides these at rest to prevent spiderweb clutter and reveals them on
 * demand when a connected node is selected or focused.
 */
export function isOnDemandRelation(relation: Pick<SpaceRelation, "kind" | "origin">) {
  return relation.kind === "derives-from" || relation.origin === "wikilink";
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
    if (!isOnDemandRelation(relation)) continue;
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
    if (!isOnDemandRelation(relation)) continue;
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
