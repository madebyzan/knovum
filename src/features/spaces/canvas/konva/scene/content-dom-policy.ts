import { imageEditOf, isIdentityImageEdit } from "../../../model/media/image-edit";
import { nodePayloadWork } from "../../host/presentation/nodes/canvas-node-work";
import type { CanvasSceneNode } from "./canvas-scene";

/**
 * Passive media & preview cards at or below 125% world zoom render directly on the Konva canvas
 * with zero DOM/Vue subtree overhead. Zooming closer, selecting/activating for playback or editing,
 * or displaying derived/source badges promotes them seamlessly to DOM.
 *
 * Tier 1 Canvas-rendered kinds:
 * - `image`: identity-edited images with `sourceRevision` and no comments/work
 * - `video`: poster + play badge with `previewPath` & `sourceRevision` and no work
 * - `audio`: static waveform + footer title with `sourceRevision` and no work (DOM player mounts on select/activate)
 * - `file`: PDF/Office cover + title footer with `previewPath`, not importing/archive, and no work
 * - `website`: hero cover + site/title/excerpt with `previewImagePath`, not loading, and no work
 */
export const CANVAS_PASSIVE_IMAGE_MAX_ZOOM = 1.25;

export function isCanvasRenderedPassiveNode(
  sceneNode: CanvasSceneNode,
  domRequiredIds?: ReadonlySet<string>,
): boolean {
  if (domRequiredIds?.has(sceneNode.node.id)) return false;
  const { data } = sceneNode.node;
  if (nodePayloadWork(data) !== undefined) return false;
  switch (data.kind) {
    case "image":
      return (
        Boolean(data.sourceRevision) &&
        (data.comments?.length ?? 0) === 0 &&
        isIdentityImageEdit(imageEditOf(data))
      );
    case "video":
      return Boolean(data.previewPath && data.sourceRevision);
    case "audio":
      return Boolean(data.sourceRevision);
    case "file":
      return Boolean(data.previewPath) && data.processingState !== "importing" && !data.entries?.length;
    case "website":
      return Boolean(data.previewImagePath) && data.metadataState !== "loading";
    default:
      return false;
  }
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
