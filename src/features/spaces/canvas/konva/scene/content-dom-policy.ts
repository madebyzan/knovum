import { imageEditOf, isIdentityImageEdit } from "../../../model/media/image-edit";
import type {
  SpaceFilePayload,
  SpaceImagePayload,
  SpaceNodePayload,
  SpaceVideoPayload,
  SpaceWebsitePayload,
} from "../../../model/nodes/node-payload";
import type { CanvasSceneNode } from "./canvas-scene";

/**
 * Single-engine passive rendering policy:
 * Passive media & preview cards render on ONE path (the Konva canvas) across all zoom levels and
 * single-click selections — eliminating Canvas<->DOM swap flashes and crop/chrome jumps on click or zoom.
 * Only explicit activation (`forcedDomIds` = `activeNodeId`, i.e., double-click/edit/play) or
 * nodes with live overlays (`domRequiredIds`, edits, comments, work) mount as DOM.
 */
const BESPOKE_WEBSITE_HOST = /(?:^|\.)(?:x\.com|twitter\.com|github\.com)$/i;

function isBespokeWebsiteUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return BESPOKE_WEBSITE_HOST.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

function isPassiveImage(data: SpaceImagePayload): boolean {
  return (
    Boolean(data.sourceRevision) &&
    (data.comments?.length ?? 0) === 0 &&
    isIdentityImageEdit(imageEditOf(data))
  );
}

function isPassiveVideo(data: SpaceVideoPayload): boolean {
  return Boolean(data.previewPath && data.sourceRevision);
}

function isPassiveFile(data: SpaceFilePayload): boolean {
  return Boolean(data.previewPath) && data.processingState !== "importing" && !data.entries?.length;
}

function isPassiveWebsite(data: SpaceWebsitePayload): boolean {
  return (
    Boolean(data.previewImagePath) &&
    data.metadataState !== "loading" &&
    !isBespokeWebsiteUrl(data.url)
  );
}

function hasPayloadWork(data: SpaceNodePayload): boolean {
  if ("processingState" in data) return Boolean(data.processingState);
  if (data.kind === "website") return data.metadataState === "loading" || data.metadataState === "failed";
  return false;
}

export function isCanvasRenderedPassiveNode(
  sceneNode: CanvasSceneNode,
  domRequiredIds?: ReadonlySet<string>,
): boolean {
  if (domRequiredIds?.has(sceneNode.node.id)) return false;
  const { data } = sceneNode.node;
  if (hasPayloadWork(data)) return false;
  switch (data.kind) {
    case "image":
      return isPassiveImage(data);
    case "video":
      return isPassiveVideo(data);
    case "file":
      return isPassiveFile(data);
    case "website":
      return isPassiveWebsite(data);
    default:
      return false;
  }
}

export function requiresDomContent(
  sceneNode: CanvasSceneNode,
  forcedDomIds: ReadonlySet<string>,
  domRequiredIds?: ReadonlySet<string>,
): boolean {
  if (forcedDomIds.has(sceneNode.node.id)) return true;
  return !isCanvasRenderedPassiveNode(sceneNode, domRequiredIds);
}
