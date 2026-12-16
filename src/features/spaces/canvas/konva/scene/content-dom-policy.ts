import { imageEditOf, isIdentityImageEdit } from "../../../model/media/image-edit";
import { nodePayloadWork } from "../../host/presentation/nodes/canvas-node-work";
import type { CanvasSceneNode } from "./canvas-scene";

/**
 * Single-engine passive rendering policy:
 * Passive media & preview cards render on ONE path (the Konva canvas) across all zoom levels and
 * single-click selections — eliminating Canvas<->DOM swap flashes and crop/chrome jumps on click or zoom.
 * Only explicit activation (`forcedDomIds` = `activeNodeId`, i.e., double-click/edit/play) or
 * nodes with live overlays (`domRequiredIds`, edits, comments, work) mount as DOM.
 *
 * Tier 1 Canvas-rendered kinds (only kinds with visual parity to their DOM card):
 * - `image`: identity-edited images with `sourceRevision` and no comments/work
 * - `video`: poster preview with `previewPath` & `sourceRevision` and no work
 * - `file`: PDF/Office cover + title footer with `previewPath`, not importing/archive, and no work
 * - `website`: standard hero card with `previewImagePath` (excluding bespoke X/Twitter & GitHub cards)
 */
export const CANVAS_PASSIVE_IMAGE_MAX_ZOOM = Number.POSITIVE_INFINITY;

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
  _zoom: number,
  forcedDomIds: ReadonlySet<string>,
  domRequiredIds?: ReadonlySet<string>,
): boolean {
  if (forcedDomIds.has(sceneNode.node.id)) return true;
  return !isCanvasRenderedPassiveNode(sceneNode, domRequiredIds);
}
