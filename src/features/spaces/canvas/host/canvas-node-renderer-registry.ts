import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceNodeKind } from "../../model/nodes/node-payload";

type NodePredicate = (node: SpaceCanvasNode) => boolean;

const forceInteractivePredicates = new Map<SpaceNodeKind, Set<NodePredicate>>();
const clipDisabledPredicates = new Map<SpaceNodeKind, Set<NodePredicate>>();

export function registerCanvasNodeInteractivePredicate(kind: SpaceNodeKind, predicate: NodePredicate) {
  let set = forceInteractivePredicates.get(kind);
  if (!set) {
    set = new Set();
    forceInteractivePredicates.set(kind, set);
  }
  set.add(predicate);
  return () => {
    set.delete(predicate);
  };
}

export function registerCanvasNodeClipDisabledPredicate(kind: SpaceNodeKind, predicate: NodePredicate) {
  let set = clipDisabledPredicates.get(kind);
  if (!set) {
    set = new Set();
    clipDisabledPredicates.set(kind, set);
  }
  set.add(predicate);
  return () => {
    set.delete(predicate);
  };
}

export function isCanvasNodeForceInteractive(node: SpaceCanvasNode): boolean {
  const predicates = forceInteractivePredicates.get(node.data.kind);
  if (!predicates) return false;
  for (const predicate of predicates) {
    if (predicate(node)) return true;
  }
  return false;
}

export function isCanvasNodeClipDisabled(node: SpaceCanvasNode): boolean {
  const predicates = clipDisabledPredicates.get(node.data.kind);
  if (!predicates) return false;
  for (const predicate of predicates) {
    if (predicate(node)) return true;
  }
  return false;
}
