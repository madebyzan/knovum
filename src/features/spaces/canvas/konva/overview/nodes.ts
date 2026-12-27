import Konva from "konva";

import { PREVIEW_CAPTION_HEIGHT } from "../../core/node-size";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasSceneNode } from "../scene/canvas-scene";
import {
  drawFooterLabel,
  drawHeaderedNodeBody,
  drawNoteLabel,
  drawTextNode,
  drawWebsiteHeroFooter,
} from "./node-labels";
import {
  drawAudioWave,
  drawNodeTextSkeleton,
  drawClippedPreviewImage,
  drawDivider,
  drawMediaSkeleton,
  drawNodeSurface,
  drawTextSkeleton,
  drawVideoPlayBadge,
} from "./node-primitives";

interface CanvasOverviewNodeOptions {
  sceneNode: CanvasSceneNode;
  palette: CanvasPalette;
  /** Whether the node is large enough on screen for its label to be drawn. */
  labelled: boolean;
  /**
   * Draws a calm placeholder skeleton instead of approximate text/cropped imagery for cards that
   * are about to mount as real DOM cards, avoiding double-render flash and layout jitter.
   */
  placeholder?: boolean;
  image?: ImageBitmap;
}

/** Whether a node drawn at `scale` is large enough on screen to carry its label. */
export function canvasOverviewLabelled({ layout, node }: CanvasSceneNode, scale: number) {
  const { width, height } = layout.frame;
  return node.data.kind === "text" ? width * scale >= 28 : width * scale >= 38 && height * scale >= 24;
}

/**
 * The reduced drawing of a node — its surface, clipped preview image, kind affordances, and label
 * or content skeleton — in the node's local coordinates. Proportions mirror the mounted DOM card
 * for each kind so zooming across the 50% overview/DOM boundary produces no layout jump.
 */
export function createCanvasOverviewNode(options: CanvasOverviewNodeOptions) {
  const { sceneNode, palette, labelled, placeholder = false, image } = options;
  const { frame } = sceneNode.layout;
  const { data } = sceneNode.node;
  const group = new Konva.Group({ listening: false });

  if (data.kind === "text") {
    if (!placeholder && labelled) drawTextNode(group, sceneNode, palette);
    else drawTextSkeleton(group, frame.width, frame.height, palette);
    return group;
  }

  const cornerRadius = data.kind === "note" ? 3 : 8;
  drawNodeSurface(group, sceneNode, palette, cornerRadius);
  if (placeholder) {
    if (data.kind === "image" || data.kind === "video") {
      drawMediaSkeleton(group, { width: frame.width, height: frame.height, cornerRadius }, palette);
    } else {
      drawNodeTextSkeleton(
        group,
        { width: frame.width, height: frame.height, startY: Math.max(12, frame.height * 0.14) },
        palette,
      );
    }
    return group;
  }
  const imageHeight = image ? drawOverviewImage(group, options, cornerRadius) : undefined;
  drawOverviewBody(group, options, imageHeight);
  return group;
}

function drawOverviewImage(group: Konva.Group, options: CanvasOverviewNodeOptions, radius: number): number {
  const { sceneNode, palette, image } = options;
  const { frame } = sceneNode.layout;
  const { kind } = sceneNode.node.data;
  const imageHeight = previewImageHeight(kind, frame.height);
  // Mirror DOM card image fitting (`cover` for proportional video & website hero, `contain` for
  // image/file) so Konva <-> DOM transitions produce zero shrink or crop jump.
  const fit = kind === "website" || kind === "video" ? "cover" : "contain";
  drawClippedPreviewImage(group, {
    width: frame.width,
    cardHeight: frame.height,
    imageHeight,
    radius,
    image: image!,
    alignTop: false,
    fit,
  });
  if (imageHeight < frame.height) drawDivider(group, frame.width, imageHeight, palette);
  return imageHeight;
}

function drawOverviewBody(
  group: Konva.Group,
  options: CanvasOverviewNodeOptions,
  imageHeight: number | undefined,
) {
  const { sceneNode, palette, labelled } = options;
  const { frame } = sceneNode.layout;
  const { data } = sceneNode.node;

  if (data.kind === "video") {
    if (!imageHeight) drawVideoPlayBadge(group, frame.width, frame.height, palette);
    return;
  }
  if (data.kind === "image") return;
  if (data.kind === "audio") {
    drawAudioWave(group, frame.width, frame.height, palette);
    if (labelled) {
      drawFooterLabel(
        group,
        { width: frame.width, height: frame.height, top: frame.height * 0.72, title: data.title },
        palette,
      );
    }
    return;
  }
  if (imageHeight !== undefined) {
    drawPicturedFooter(group, options, imageHeight);
    return;
  }
  if (data.kind === "note") {
    if (labelled) drawNoteLabel(group, sceneNode, palette);
    else
      drawNodeTextSkeleton(
        group,
        { width: frame.width, height: frame.height, startY: Math.max(10, frame.height * 0.12) },
        palette,
      );
    return;
  }
  drawHeaderedNodeBody(group, sceneNode, palette, { showLabel: labelled });
}

function drawPicturedFooter(group: Konva.Group, options: CanvasOverviewNodeOptions, imageHeight: number) {
  const { sceneNode, palette, labelled } = options;
  const { frame } = sceneNode.layout;
  const { data } = sceneNode.node;
  if (!labelled) {
    drawNodeTextSkeleton(
      group,
      { width: frame.width, height: frame.height, startY: imageHeight + 8 },
      palette,
    );
    return;
  }
  if (data.kind === "website") {
    drawWebsiteHeroFooter(group, sceneNode, imageHeight, palette);
    return;
  }
  drawFooterLabel(
    group,
    { width: frame.width, height: frame.height, top: imageHeight, title: data.title },
    palette,
  );
}

function previewImageHeight(kind: CanvasSceneNode["node"]["data"]["kind"], height: number): number {
  if (kind === "image" || kind === "video") return height;
  if (kind === "website") return height * 0.54;
  return Math.max(height * 0.55, height - PREVIEW_CAPTION_HEIGHT);
}
