import Konva from "konva";

import { CANVAS_NODE_HEADER_HEIGHT, DEFAULT_CANVAS_TEXT_FONT_SIZE } from "../../core/node-size";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasSceneNode } from "../scene/canvas-scene";
import { drawNodeTextSkeleton, drawDivider } from "./node-primitives";

interface FooterLabelSpec {
  width: number;
  height: number;
  top: number;
  title: string;
}

export function drawTextNode(group: Konva.Group, sceneNode: CanvasSceneNode, palette: CanvasPalette) {
  const { frame, appearance } = sceneNode.layout;
  const { data } = sceneNode.node;
  if (data.kind !== "text") return;
  group.add(
    new Konva.Text({
      text: (data.plainText.trim() || data.title).slice(0, 300),
      width: frame.width,
      height: frame.height,
      fontSize: (appearance?.fontSize ?? DEFAULT_CANVAS_TEXT_FONT_SIZE) * (appearance?.typographyScale ?? 1),
      fontStyle: appearance?.fontWeight === "bold" ? "bold" : "normal",
      fill: palette.foreground,
      listening: false,
    }),
  );
}

export function drawNoteLabel(group: Konva.Group, sceneNode: CanvasSceneNode, palette: CanvasPalette) {
  const { frame, appearance } = sceneNode.layout;
  const { data } = sceneNode.node;
  if (data.kind !== "note") return;
  group.add(
    new Konva.Text({
      x: 12,
      y: 12,
      width: Math.max(0, frame.width - 24),
      height: Math.max(0, frame.height - 24),
      text: (data.plainText.trim() || data.title).slice(0, 450),
      fontFamily: palette.typography.fontFamily,
      fontSize: (appearance?.fontSize ?? DEFAULT_CANVAS_TEXT_FONT_SIZE) * (appearance?.typographyScale ?? 1),
      fontStyle: appearance?.fontWeight === "bold" ? "bold" : "normal",
      fill: palette.foreground,
      ellipsis: true,
      listening: false,
    }),
  );
}

export function drawFooterLabel(group: Konva.Group, spec: FooterLabelSpec, palette: CanvasPalette) {
  const footerHeight = Math.max(0, spec.height - spec.top);
  group.add(
    new Konva.Text({
      x: 12,
      y: spec.top,
      width: Math.max(0, spec.width - 24),
      height: footerHeight,
      verticalAlign: "middle",
      text: spec.title.slice(0, 120),
      fontFamily: palette.typography.fontFamily,
      fontSize: 12,
      fontStyle: "600",
      lineHeight: 1.35,
      fill: palette.foreground,
      ellipsis: true,
      listening: false,
    }),
  );
}

export function drawWebsiteHeroFooter(
  group: Konva.Group,
  sceneNode: CanvasSceneNode,
  imageHeight: number,
  palette: CanvasPalette,
) {
  const { frame } = sceneNode.layout;
  const { data } = sceneNode.node;
  if (data.kind !== "website") return;
  const textWidth = Math.max(0, frame.width - 24);
  const meta = websiteOverviewMeta(data);
  let cursorY = imageHeight + 8;

  if (meta && cursorY + 14 < frame.height) {
    group.add(
      new Konva.Text({
        x: 12,
        y: cursorY,
        width: textWidth,
        height: 14,
        text: meta,
        fontFamily: palette.typography.fontFamily,
        fontSize: 10.5,
        fill: palette.foregroundSecondary,
        ellipsis: true,
        wrap: "none",
        listening: false,
      }),
    );
    cursorY += 17;
  }

  const excerpt = (data.description || data.contentPreview || "").replace(/\s+/gu, " ").trim();
  const titleHeight = excerpt ? 18 : Math.max(18, frame.height - cursorY - 8);
  group.add(
    new Konva.Text({
      x: 12,
      y: cursorY,
      width: textWidth,
      height: Math.min(titleHeight, Math.max(0, frame.height - cursorY - 6)),
      text: data.title.slice(0, 120),
      fontFamily: palette.typography.fontFamily,
      fontSize: 13,
      fontStyle: "600",
      lineHeight: 1.3,
      fill: palette.foreground,
      ellipsis: true,
      wrap: excerpt ? "none" : "word",
      listening: false,
    }),
  );
  cursorY += titleHeight + 4;

  const remainingHeight = frame.height - cursorY - 8;
  if (excerpt && remainingHeight >= 14) {
    group.add(
      new Konva.Text({
        x: 12,
        y: cursorY,
        width: textWidth,
        height: remainingHeight,
        text: excerpt.slice(0, 200),
        fontFamily: palette.typography.fontFamily,
        fontSize: 11,
        lineHeight: 1.38,
        fill: palette.foregroundSecondary,
        ellipsis: true,
        listening: false,
      }),
    );
  }
}

export function drawHeaderedNodeBody(
  group: Konva.Group,
  sceneNode: CanvasSceneNode,
  palette: CanvasPalette,
  options: { showLabel: boolean },
) {
  const labelled = options.showLabel;
  const { frame } = sceneNode.layout;
  const { data } = sceneNode.node;
  if (!labelled) {
    drawNodeTextSkeleton(
      group,
      { width: frame.width, height: frame.height, startY: Math.max(10, frame.height * 0.12) },
      palette,
    );
    return;
  }
  const headerHeight = Math.min(CANVAS_NODE_HEADER_HEIGHT, frame.height * 0.32);
  drawDivider(group, frame.width, headerHeight, palette);
  group.add(
    new Konva.Text({
      x: 12,
      y: 0,
      width: Math.max(0, frame.width - 24),
      height: headerHeight,
      verticalAlign: "middle",
      text: data.title.slice(0, 100),
      fontFamily: palette.typography.fontFamily,
      fontSize: 13,
      fontStyle: "600",
      fill: palette.foreground,
      ellipsis: true,
      wrap: "none",
      listening: false,
    }),
  );
  const bodyTop = headerHeight + 10;
  const bodyHeight = frame.height - bodyTop - 10;
  if (bodyHeight < 18) return;
  const bodySnippet = overviewBodySnippet(data);
  if (bodySnippet) {
    group.add(
      new Konva.Text({
        x: 12,
        y: bodyTop,
        width: Math.max(0, frame.width - 24),
        height: bodyHeight,
        text: bodySnippet,
        fontFamily: palette.typography.fontFamily,
        fontSize: 12,
        lineHeight: 1.45,
        fill: palette.foregroundSecondary,
        ellipsis: true,
        listening: false,
      }),
    );
    return;
  }
  drawNodeTextSkeleton(group, { width: frame.width, height: frame.height, startY: bodyTop }, palette);
}

function websiteOverviewMeta(data: Extract<CanvasSceneNode["node"]["data"], { kind: "website" }>): string {
  let host = data.url;
  try {
    host = new URL(data.url).hostname.replace(/^www\./u, "");
  } catch {
    host = data.url;
  }
  const siteName = data.siteName?.trim();
  return siteName && siteName !== data.title ? `${siteName} · ${host}` : host;
}

function overviewBodySnippet(data: CanvasSceneNode["node"]["data"]): string | undefined {
  if (data.kind === "markdown") {
    return (
      data.text
        .replace(/^#{1,6}\s+/gmu, "")
        .replace(/[*_`~]+/gu, "")
        .trim()
        .slice(0, 500) || undefined
    );
  }
  if (data.kind === "code") return data.previewText?.trim().slice(0, 400) || undefined;
  if (data.kind === "website")
    return (data.description || data.contentPreview || "").trim().slice(0, 300) || undefined;
  return undefined;
}
