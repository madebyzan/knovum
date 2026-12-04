import type { JsonCanvasDocumentV1 } from "../contracts/generated/JsonCanvasDocumentV1";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { describeSpaceNode } from "../model/nodes/node-description";
import type { CanvasMirrorNote } from "./canvas-exchange-port";

export function mirrorNotes(
  document: JsonCanvasDocumentV1,
  nodes: readonly SpaceCanvasNode[],
): CanvasMirrorNote[] {
  const textNodeIds = new Set<string>();
  for (const node of document.nodes ?? []) {
    if (node.type === "text") textNodeIds.add(node.id);
  }
  return nodes.filter((node) => textNodeIds.has(node.id)).map(mirrorNote);
}

function mirrorNote(node: SpaceCanvasNode): CanvasMirrorNote {
  return {
    id: node.id,
    kind: node.data.kind,
    title: node.data.title,
    tags: node.data.tags ?? [],
    text: describeSpaceNode(node.data) ?? "",
  };
}
