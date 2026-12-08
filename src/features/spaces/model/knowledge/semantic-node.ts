import type { SpaceCanvasNode } from "../nodes/canvas-node";
import type { SpaceNodePayload } from "../nodes/node-payload";

const NON_SEMANTIC_KINDS = new Set<SpaceNodePayload["kind"]>(["credential", "portal", "text"]);

function isSemanticNodeContent(data: SpaceNodePayload) {
  return !NON_SEMANTIC_KINDS.has(data.kind);
}

export function isSpaceSemanticNode(node: SpaceCanvasNode) {
  return isSemanticNodeContent(node.data);
}
