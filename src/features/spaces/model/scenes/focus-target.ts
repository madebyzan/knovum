import { relationNeighborhood } from "../knowledge/relation-graph";
import type { SpaceRelation } from "../relations/relation";

type SelectionFocusMode = "connections" | "selection";

export interface SelectionFocusTarget {
  mode: SelectionFocusMode;
  nodeIds: string[];
}

interface SelectionFocusInput {
  contentIds: readonly string[];
  relations: readonly SpaceRelation[];
  isSection?: boolean;
}

/**
 * Resolves a meaningful canvas focus target from the active selection.
 *
 * - Selecting a section or multiple cards focuses that exact subset.
 * - Selecting a single connected card focuses its 1-hop knowledge neighborhood (the card plus its
 *   directly linked sources, derived outputs, and semantic neighbors).
 * - Selecting a single isolated card with no connections returns `undefined` so the UI never offers
 *   a no-value single-card dim mode.
 */
export function resolveSelectionFocusTarget({
  contentIds,
  relations,
  isSection = false,
}: SelectionFocusInput): SelectionFocusTarget | undefined {
  if (contentIds.length === 0) return undefined;
  if (isSection || contentIds.length > 1) {
    return { mode: "selection", nodeIds: [...contentIds] };
  }
  const neighborhood = [...relationNeighborhood(relations, contentIds, 1)];
  return neighborhood.length > 1 ? { mode: "connections", nodeIds: neighborhood } : undefined;
}
