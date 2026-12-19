import type { ImageExecutionTarget } from "../../../shared/contracts/generated/spaces/ImageExecutionTarget";
import { deriveImage } from "../actions/image-operation";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";

export function canRemoveImageBackground(node: SpaceCanvasNode | undefined): boolean {
  return (
    node?.data.kind === "image" &&
    Boolean(node.data.assetPath && node.data.sourceRevision && node.data.knowledgeRevision)
  );
}

export async function createImageCutout(source: SpaceCanvasNode, execution?: ImageExecutionTarget) {
  if (!canRemoveImageBackground(source)) return;
  return deriveImage(source, { kind: "remove-background" }, { execution });
}
