import { imageEditOf, isIdentityImageEdit } from "../../../model/media/image-edit";
import { nodePayloadWork } from "../../host/presentation/nodes/canvas-node-work";
import type { CanvasSceneNode } from "./canvas-scene";

/**
 * Passive images at or below 125% world zoom match `SpaceCanvasImage` (`previewPath` + `object-contain`),
 * so they render directly on the Konva canvas with zero DOM/Vue subtree overhead. Zooming closer,
 * selecting/editing, or displaying derived/source badges promotes them seamlessly to DOM.
 */
export const CANVAS_PASSIVE_IMAGE_MAX_ZOOM = 1.25;

export function isCanvasRenderedPassiveNode(
  sceneNode: CanvasSceneNode,
  domRequiredIds?: ReadonlySet<string>,
): boolean {
  if (domRequiredIds?.has(sceneNode.node.id)) return false;
  const { data } = sceneNode.node;
  if (data.kind !== "image") return false;
  if (!data.sourceRevision) return false;
  if (nodePayloadWork(data) !== undefined) return false;
  if ((data.comments?.length ?? 0) > 0) return false;
  return isIdentityImageEdit(imageEditOf(data));
}

export function requiresDomContent(
  sceneNode: CanvasSceneNode,
  zoom: number,
  prioritizedIds: ReadonlySet<string>,
  domRequiredIds?: ReadonlySet<string>,
): boolean {
  if (prioritizedIds.has(sceneNode.node.id)) return true;
  if (zoom > CANVAS_PASSIVE_IMAGE_MAX_ZOOM) return true;
  return !isCanvasRenderedPassiveNode(sceneNode, domRequiredIds);
}
