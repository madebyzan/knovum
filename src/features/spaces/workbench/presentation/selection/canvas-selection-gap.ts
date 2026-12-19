import { canvasChromeMetrics, showsConnectorControls } from "../../../canvas/core/canvas-chrome-layout";
import { isCanvasNodeConnectable } from "../../../canvas/core/canvas-node-interaction";
import type { CanvasNodeFrame } from "../../../canvas/core/schema/document";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";

const { connector, group } = canvasChromeMetrics(1);
const connectorGap = Math.ceil(connector.offset + connector.radius + connector.hitExtension / 2 + 4);
const groupGap = Math.ceil(group.rotationOffset + group.handleRadius + group.hitStrokeWidth / 2 + 4);

export function canvasSelectionGap(options: {
  readonly node: SpaceCanvasNode | undefined;
  readonly hasGroup: boolean;
  readonly bounds?: Pick<CanvasNodeFrame, "width" | "height"> | undefined;
  readonly zoom?: number | undefined;
}): number {
  const { node, hasGroup, bounds, zoom } = options;
  const connectorsVisible =
    Boolean(node && isCanvasNodeConnectable(node)) &&
    (bounds === undefined || zoom === undefined || showsConnectorControls(bounds, zoom));
  const contentGap = connectorsVisible ? connectorGap : 12;
  return hasGroup ? Math.max(contentGap, groupGap) : contentGap;
}
