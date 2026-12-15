import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import { createStructureIndex } from "../../../model/structure/structure-index";

/**
 * Lightweight GPU-layer translation state for an active `structure.move` drag.
 *
 * Instead of cloning the entire `SpaceEditSnapshot` and rebuilding RBush spatial indexes +
 * 2048px overview tiles on every pointermove frame, translation drags compute the moving
 * structure/content ID sets once at drag start and publish only `(dx, dy)` per frame.
 */
export interface CanvasDragTranslation {
  /** All structure node IDs (sections, groups, content wrappers) moving with this drag. */
  readonly structureNodeIds: ReadonlySet<string>;
  /** All content node IDs moving with this drag. */
  readonly nodeIds: ReadonlySet<string>;
  readonly dx: number;
  readonly dy: number;
}

export function collectDragTranslationSets(
  snapshot: SpaceEditSnapshot,
  rootIds: readonly string[],
): { structureNodeIds: ReadonlySet<string>; nodeIds: ReadonlySet<string> } {
  const index = createStructureIndex(snapshot.structure);
  const structureNodeIds = new Set<string>();
  const nodeIds = new Set<string>();
  const stack = [...rootIds];

  while (stack.length > 0) {
    const id = stack.pop()!;
    if (structureNodeIds.has(id)) continue;
    const structureNode = index.structureById.get(id);
    if (!structureNode) continue;
    structureNodeIds.add(id);
    if (structureNode.kind === "content") {
      nodeIds.add(structureNode.nodeId);
    }
    const children = index.childrenByParent.get(id);
    if (children) {
      for (const child of children) stack.push(child.id);
    }
  }

  return { structureNodeIds, nodeIds };
}
