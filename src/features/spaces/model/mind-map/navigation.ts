import type { MarkmapNode, Side } from "@markmap/core";

import type { MindMapNodeEntry } from "./document";

export type MindMapArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export interface MindMapNavigationInput {
  readonly root: MarkmapNode;
  readonly indexById: ReadonlyMap<string, MindMapNodeEntry>;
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
  entry: MindMapNodeEntry,
  parent: MarkmapNode | undefined,
  delta: -1 | 1,
): MindMapNavigationStep | undefined {
  const siblings = parent?.children;
  if (!siblings || siblings.length <= 1) return undefined;
  const next = siblings[entry.siblingIndex + delta];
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
  entry: MindMapNodeEntry,
  parent: MarkmapNode | undefined,
  input: MindMapNavigationInput,
): MindMapNavigationStep | undefined {
  if (!parent) {
    const preferred: Side = input.key === "ArrowLeft" ? "left" : "right";
    const match = entry.node.children.find((child) => input.directionOf(child.id) === preferred);
    return moveIntoChild(entry.node, input.foldedIds, match ?? entry.node.children[0]);
  }
  const direction = input.directionOf(entry.node.id) ?? "right";
  const outwardKey: MindMapArrowKey = direction === "left" ? "ArrowLeft" : "ArrowRight";
  return input.key === outwardKey ? moveIntoChild(entry.node, input.foldedIds) : { nextNodeId: parent.id };
}

/**
 * Resolves O(1) desktop keyboard arrow-key navigation across horizontal Mind Map layouts
 * (`two-sided` and `tree`), respecting each branch's rendered growth direction.
 */
export function navigateMindMapNode(input: MindMapNavigationInput): MindMapNavigationStep | undefined {
  const entry = input.currentId ? input.indexById.get(input.currentId) : undefined;
  if (!entry) return { nextNodeId: input.root.id };

  const parent = entry.parentId ? input.indexById.get(entry.parentId)?.node : undefined;
  if (input.key === "ArrowUp") return moveSibling(entry, parent, -1);
  if (input.key === "ArrowDown") return moveSibling(entry, parent, 1);
  return navigateHorizontal(entry, parent, input);
}
