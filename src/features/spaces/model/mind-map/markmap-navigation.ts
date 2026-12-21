import type { MarkmapNode, Side } from "@markmap/core";

export type MarkmapArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export interface MarkmapNavigationInput {
  readonly root: MarkmapNode;
  readonly currentId: string | undefined;
  readonly key: MarkmapArrowKey;
  readonly foldedIds: ReadonlySet<string>;
  readonly directionOf: (nodeId: string) => Side | undefined;
}

export interface MarkmapNavigationStep {
  readonly nextNodeId: string;
  readonly unfoldNodeId?: string | undefined;
}

interface NodeLocation {
  readonly node: MarkmapNode;
  readonly parent: MarkmapNode | undefined;
  readonly siblingIndex: number;
}

function findNodeLocation(root: MarkmapNode, targetId: string): NodeLocation | undefined {
  if (root.id === targetId) return { node: root, parent: undefined, siblingIndex: 0 };
  const stack: Array<{ parent: MarkmapNode }> = [{ parent: root }];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (let index = 0; index < current.parent.children.length; index += 1) {
      const child = current.parent.children[index]!;
      if (child.id === targetId) return { node: child, parent: current.parent, siblingIndex: index };
      if (child.children.length > 0) stack.push({ parent: child });
    }
  }
  return undefined;
}

function moveSibling(location: NodeLocation, delta: -1 | 1): MarkmapNavigationStep | undefined {
  const siblings = location.parent?.children;
  if (!siblings || siblings.length <= 1) return undefined;
  const next = siblings[location.siblingIndex + delta];
  return next ? { nextNodeId: next.id } : undefined;
}

function moveIntoChild(
  node: MarkmapNode,
  foldedIds: ReadonlySet<string>,
  target: MarkmapNode | undefined = node.children[0],
): MarkmapNavigationStep | undefined {
  if (!target) return undefined;
  return foldedIds.has(node.id)
    ? { nextNodeId: target.id, unfoldNodeId: node.id }
    : { nextNodeId: target.id };
}

function navigateVertical(
  location: NodeLocation,
  key: MarkmapArrowKey,
  foldedIds: ReadonlySet<string>,
): MarkmapNavigationStep | undefined {
  if (key === "ArrowLeft") return moveSibling(location, -1);
  if (key === "ArrowRight") return moveSibling(location, 1);
  if (key === "ArrowDown") return moveIntoChild(location.node, foldedIds);
  return location.parent ? { nextNodeId: location.parent.id } : undefined;
}

function navigateHorizontal(
  location: NodeLocation,
  direction: Side,
  input: MarkmapNavigationInput,
): MarkmapNavigationStep | undefined {
  if (input.key === "ArrowUp") return moveSibling(location, -1);
  if (input.key === "ArrowDown") return moveSibling(location, 1);

  if (!location.parent) {
    const preferred: Side = input.key === "ArrowLeft" ? "left" : "right";
    const match = location.node.children.find((child) => input.directionOf(child.id) === preferred);
    return moveIntoChild(location.node, input.foldedIds, match ?? location.node.children[0]);
  }

  const outwardKey: MarkmapArrowKey = direction === "left" ? "ArrowLeft" : "ArrowRight";
  return input.key === outwardKey
    ? moveIntoChild(location.node, input.foldedIds)
    : { nextNodeId: location.parent.id };
}

/**
 * Resolves desktop keyboard arrow-key navigation across Markmap's two-sided, tree, and org-chart
 * layouts, respecting each branch's rendered growth direction.
 */
export function navigateMarkmapNode(input: MarkmapNavigationInput): MarkmapNavigationStep | undefined {
  if (!input.currentId) return { nextNodeId: input.root.id };
  const location = findNodeLocation(input.root, input.currentId);
  if (!location) return { nextNodeId: input.root.id };

  const direction = input.directionOf(input.currentId) ?? "right";
  if (direction === "bottom" || direction === "top") {
    return navigateVertical(location, input.key, input.foldedIds);
  }
  return navigateHorizontal(location, direction, input);
}
