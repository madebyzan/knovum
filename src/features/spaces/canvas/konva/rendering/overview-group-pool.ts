import Konva from "konva";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import { createCanvasOverviewNode } from "../overview/nodes";
import type { CanvasSceneNode } from "../scene/canvas-scene";

export interface OverviewDrawing {
  sceneNode: CanvasSceneNode;
  palette: CanvasPalette;
  labelled: boolean;
  placeholder: boolean;
  source: string | undefined;
}

interface DrawnOverview extends OverviewDrawing {
  group: Konva.Group;
  image: ImageBitmap | undefined;
}

/** Manages per-node dynamic Konva overview groups (un-tiled nodes, layout previews, focused nodes). */
export function createOverviewGroupPool() {
  const drawnByNodeId = new Map<string, DrawnOverview>();

  function sync(nodeId: string, drawing: OverviewDrawing, image: ImageBitmap | undefined): Konva.Group {
    const drawn = drawnByNodeId.get(nodeId);
    if (drawn && sameDrawing(drawn, drawing) && drawn.image === image) {
      drawn.sceneNode = drawing.sceneNode;
      return drawn.group;
    }
    const next: DrawnOverview = drawn
      ? Object.assign(drawn, drawing, { image })
      : { ...drawing, group: new Konva.Group({ listening: false }), image };
    drawnByNodeId.set(nodeId, next);
    next.group.destroyChildren();
    next.group.add(
      createCanvasOverviewNode({
        sceneNode: next.sceneNode,
        palette: next.palette,
        labelled: next.labelled,
        placeholder: next.placeholder,
        ...(next.image ? { image: next.image } : {}),
      }),
    );
    return next.group;
  }

  function prune(activeGroupIds: ReadonlySet<string>) {
    for (const [nodeId, drawn] of drawnByNodeId) {
      if (activeGroupIds.has(nodeId)) continue;
      drawn.group.destroy();
      drawnByNodeId.delete(nodeId);
    }
  }

  function dispose() {
    for (const drawn of drawnByNodeId.values()) drawn.group.destroy();
    drawnByNodeId.clear();
  }

  return { sync, prune, dispose };
}

export function syncOverviewLayerChildren(
  layer: Konva.Layer,
  desired: readonly (Konva.Image | Konva.Group)[],
) {
  const desiredSet = new Set<Konva.Node>(desired);
  for (const child of layer.getChildren().slice()) {
    if (!desiredSet.has(child)) child.remove();
  }
  for (let index = 0; index < desired.length; index += 1) {
    const node = desired[index]!;
    if (node.getParent() !== layer) layer.add(node);
    if (node.index !== index) node.zIndex(index);
  }
}

function sameDrawing(current: OverviewDrawing, next: OverviewDrawing) {
  const before = current.sceneNode.layout;
  const after = next.sceneNode.layout;
  return (
    current.sceneNode.node === next.sceneNode.node &&
    current.palette === next.palette &&
    current.labelled === next.labelled &&
    current.placeholder === next.placeholder &&
    current.source === next.source &&
    before.frame.width === after.frame.width &&
    before.frame.height === after.frame.height &&
    before.appearance === after.appearance
  );
}
