import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import { canvasChromeMetrics, showsConnectorControls } from "../../../core/canvas-chrome-metrics";
import { isCanvasNodeConnectable } from "../../../core/canvas-node-interaction";
import type { CanvasNodeFrame } from "../../../core/schema/document";

const { connector, group } = canvasChromeMetrics(1);
const connectorGap = Math.ceil(connector.offset + connector.radius + connector.hitExtension / 2 + 4);
const groupGap = Math.ceil(group.rotationOffset + group.handleRadius + group.hitStrokeWidth / 2 + 4);

export function canvasSelectionGap(
  node: SpaceCanvasNode | undefined,
  hasGroup: boolean,
  bounds?: Pick<CanvasNodeFrame, "width" | "height">,
  zoom?: number,
): number {
  const connectorsVisible =
    Boolean(node && isCanvasNodeConnectable(node)) &&
    (bounds === undefined || zoom === undefined || showsConnectorControls(bounds, zoom));
  const contentGap = connectorsVisible ? connectorGap : 12;
  return hasGroup ? Math.max(contentGap, groupGap) : contentGap;
}
