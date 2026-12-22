import type { MarkmapNode, Side } from "@markmap/core";

import type { MindMapNodeProjection } from "./document";

export type MindMapArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export interface MindMapNavigationInput {
  readonly root: MarkmapNode;
  readonly indexById: ReadonlyMap<string, MindMapNodeProjection>;
  readonly currentId: string | undefined;
  readonly key: MindMapArrowKey;
  readonly foldedIds: ReadonlySet<string>;
  readonly directionOf: (nodeId: string) => Side | undefined;
}

export interface MindMapNavigationStep {
  readonly nextNodeId: string;
  readonly unfoldNodeId?: string | undefined;
}

function moveSibling(
  projection: MindMapNodeProjection,
  parent: MarkmapNode | undefined,
  delta: -1 | 1,
): MindMapNavigationStep | undefined {
  const siblings = parent?.children;
  if (!siblings || siblings.length <= 1) return undefined;
  const next = siblings[projection.siblingIndex + delta];
  return next ? { nextNodeId: next.id } : undefined;
}

function moveIntoChild(
  node: MarkmapNode,
  foldedIds: ReadonlySet<string>,
  target: MarkmapNode | undefined = node.children[0],
): MindMapNavigationStep | undefined {
  if (!target) return undefined;
  return foldedIds.has(node.id)
    ? { nextNodeId: target.id, unfoldNodeId: node.id }
    : { nextNodeId: target.id };
}

function navigateHorizontal(
  projection: MindMapNodeProjection,
  parent: MarkmapNode | undefined,
  input: MindMapNavigationInput,
): MindMapNavigationStep | undefined {
  if (!parent) {
    const preferred: Side = input.key === "ArrowLeft" ? "left" : "right";
    const match = projection.node.children.find((child) => input.directionOf(child.id) === preferred);
    return moveIntoChild(projection.node, input.foldedIds, match ?? projection.node.children[0]);
  }
  const direction = input.directionOf(projection.node.id) ?? "right";
  const outwardKey: MindMapArrowKey = direction === "left" ? "ArrowLeft" : "ArrowRight";
  return input.key === outwardKey
    ? moveIntoChild(projection.node, input.foldedIds)
    : { nextNodeId: parent.id };
}

/**
 * Resolves O(1) desktop keyboard arrow-key navigation across horizontal Mind Map layouts
 * (`two-sided` and `tree`), respecting each branch's rendered growth direction.
 */
export function navigateMindMapNode(input: MindMapNavigationInput): MindMapNavigationStep | undefined {
  const projection = input.currentId ? input.indexById.get(input.currentId) : undefined;
  if (!projection) return { nextNodeId: input.root.id };

  const parent = projection.parentId ? input.indexById.get(projection.parentId)?.node : undefined;
  if (input.key === "ArrowUp") return moveSibling(projection, parent, -1);
  if (input.key === "ArrowDown") return moveSibling(projection, parent, 1);
  return navigateHorizontal(projection, parent, input);
}
