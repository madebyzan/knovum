import { imageEditOf, isIdentityImageEdit } from "../../../model/media/image-edit";
import { nodePayloadWork } from "../../host/presentation/nodes/canvas-node-work";
import type { CanvasSceneNode } from "./canvas-scene";

/**
 * Passive media & preview cards at or below 125% world zoom render directly on the Konva canvas
 * with zero DOM/Vue subtree overhead. Zooming closer, explicitly activating for playback or
 * editing (`activeNodeId`), or displaying derived/source badges promotes them to DOM.
 *
 * Tier 1 Canvas-rendered kinds (only kinds with visual parity to their DOM card):
 * - `image`: identity-edited images with `sourceRevision` and no comments/work
 * - `video`: poster preview with `previewPath` & `sourceRevision` and no work
 * - `file`: PDF/Office cover + title footer with `previewPath`, not importing/archive, and no work
 * - `website`: standard hero card with `previewImagePath` (excluding bespoke X/Twitter & GitHub cards)
 */
export const CANVAS_PASSIVE_IMAGE_MAX_ZOOM = 1.25;

const BESPOKE_WEBSITE_HOST = /(?:^|\.)(?:x\.com|twitter\.com|github\.com)$/i;

function isBespokeWebsiteUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return BESPOKE_WEBSITE_HOST.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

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
    case "file":
      return Boolean(data.previewPath) && data.processingState !== "importing" && !data.entries?.length;
    case "website":
      return (
        Boolean(data.previewImagePath) &&
        data.metadataState !== "loading" &&
        !isBespokeWebsiteUrl(data.url)
      );
    default:
      return false;
  }
}

export function requiresDomContent(
  sceneNode: CanvasSceneNode,
  zoom: number,
  forcedDomIds: ReadonlySet<string>,
  domRequiredIds?: ReadonlySet<string>,
): boolean {
  if (forcedDomIds.has(sceneNode.node.id)) return true;
  if (zoom > CANVAS_PASSIVE_IMAGE_MAX_ZOOM) return true;
  return !isCanvasRenderedPassiveNode(sceneNode, domRequiredIds);
}
