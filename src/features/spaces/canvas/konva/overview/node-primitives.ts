import { clamp } from "es-toolkit";
import Konva from "konva";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasSceneNode } from "../scene/canvas-scene";

interface ClippedImageSpec {
  width: number;
  cardHeight: number;
  imageHeight: number;
  radius: number;
  image: ImageBitmap;
  alignTop?: boolean;
  fit?: "cover" | "contain";
}

interface CardSkeletonSpec {
  width: number;
  height: number;
  startY: number;
}

interface MediaSkeletonSpec {
  width: number;
  height: number;
  cornerRadius: number;
}

export function drawNodeSurface(
  group: Konva.Group,
  sceneNode: CanvasSceneNode,
  palette: CanvasPalette,
  cornerRadius: number,
) {
  const { frame, appearance } = sceneNode.layout;
  const note = sceneNode.node.data.kind === "note";
  const fill =
    appearance?.customFill ?? (appearance?.fill ? palette.contentFillByPreset[appearance.fill] : undefined);
  group.add(
    new Konva.Rect({
      width: frame.width,
      height: frame.height,
      fill: fill ?? (note ? palette.contentFillByPreset.yellow : palette.panel),
      stroke: palette.border,
      strokeWidth: 1,
      strokeScaleEnabled: false,
      cornerRadius,
      listening: false,
    }),
  );
}

export function drawClippedPreviewImage(group: Konva.Group, spec: ClippedImageSpec) {
  const { width, cardHeight, imageHeight, radius, image, alignTop = false, fit = "cover" } = spec;
  const bottomRadius = imageHeight >= cardHeight ? radius : 0;
  const clipped = new Konva.Group({
    listening: false,
    clipFunc: (ctx) => {
      ctx.beginPath();
      ctx.moveTo(radius, 0);
      ctx.lineTo(width - radius, 0);
      ctx.quadraticCurveTo(width, 0, width, radius);
      ctx.lineTo(width, imageHeight - bottomRadius);
      ctx.quadraticCurveTo(width, imageHeight, width - bottomRadius, imageHeight);
      ctx.lineTo(bottomRadius, imageHeight);
      ctx.quadraticCurveTo(0, imageHeight, 0, imageHeight - bottomRadius);
      ctx.lineTo(0, radius);
      ctx.quadraticCurveTo(0, 0, radius, 0);
      ctx.closePath();
    },
  });
  if (fit === "contain") {
    const scale = Math.min(width / Math.max(image.width, 1), imageHeight / Math.max(image.height, 1));
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    clipped.add(
      new Konva.Image({
        image,
        x: (width - drawWidth) / 2,
        y: (imageHeight - drawHeight) / 2,
        width: drawWidth,
        height: drawHeight,
        listening: false,
      }),
    );
  } else {
    clipped.add(
      new Konva.Image({
        image,
        width,
        height: imageHeight,
        crop: coverCrop(image, width, imageHeight, alignTop),
        listening: false,
      }),
    );
  }
  group.add(clipped);
}

export function drawDivider(group: Konva.Group, width: number, y: number, palette: CanvasPalette) {
  group.add(
    new Konva.Line({
      points: [0, y, width, y],
      stroke: palette.border,
      strokeWidth: 1,
      strokeScaleEnabled: false,
      opacity: 0.7,
      listening: false,
    }),
  );
}

export function drawVideoPlayBadge(
  group: Konva.Group,
  width: number,
  height: number,
  palette: CanvasPalette,
) {
  const radius = clamp(Math.min(width, height) * 0.14, 12, 26);
  const cx = width / 2;
  const cy = height / 2;
  group.add(
    new Konva.Circle({
      x: cx,
      y: cy,
      radius,
      fill: palette.foreground,
      opacity: 0.45,
      listening: false,
    }),
  );
  const tri = radius * 0.48;
  group.add(
    new Konva.Line({
      points: [cx - tri * 0.65, cy - tri, cx + tri * 1.05, cy, cx - tri * 0.65, cy + tri],
      closed: true,
      fill: palette.panel,
      opacity: 0.92,
      listening: false,
    }),
  );
}

export function drawAudioWave(group: Konva.Group, width: number, height: number, palette: CanvasPalette) {
  const middle = height * 0.44;
  for (let index = 0; index < 12; index += 1) {
    const barHeight = 8 + ((index * 7) % 17);
    group.add(
      new Konva.Rect({
        x: width * 0.17 + index * (width * 0.055),
        y: middle - barHeight / 2,
        width: Math.max(2, width * 0.018),
        height: barHeight,
        fill: palette.foregroundSecondary,
        cornerRadius: 2,
        listening: false,
      }),
    );
  }
}

export function drawTextSkeleton(group: Konva.Group, width: number, height: number, palette: CanvasPalette) {
  const barHeight = clamp(height * 0.22, 6, 16);
  const gap = Math.max(6, barHeight * 0.7);
  [0.85, 0.62].forEach((ratio, index) => {
    const y = index * (barHeight + gap);
    if (y + barHeight > height) return;
    group.add(
      new Konva.Rect({
        x: 0,
        y,
        width: width * ratio,
        height: barHeight,
        fill: palette.foregroundSecondary,
        opacity: index === 0 ? 0.42 : 0.26,
        cornerRadius: barHeight / 2,
        listening: false,
      }),
    );
  });
}

export function drawMediaSkeleton(group: Konva.Group, spec: MediaSkeletonSpec, palette: CanvasPalette) {
  group.add(
    new Konva.Rect({
      width: spec.width,
      height: spec.height,
      fill: palette.foregroundSecondary,
      opacity: 0.11,
      cornerRadius: spec.cornerRadius,
      listening: false,
    }),
  );
}

export function drawNodeTextSkeleton(group: Konva.Group, spec: CardSkeletonSpec, palette: CanvasPalette) {
  const { width, height, startY } = spec;
  const insetX = Math.max(10, width * 0.1);
  const usableWidth = Math.max(0, width - insetX * 2);
  const barHeight = clamp(height * 0.075, 6, 12);
  const gap = Math.max(6, barHeight * 0.85);
  [
    { ratio: 0.65, opacity: 0.42 },
    { ratio: 0.92, opacity: 0.2 },
    { ratio: 0.78, opacity: 0.2 },
  ].forEach(({ ratio, opacity }, index) => {
    const y = startY + index * (barHeight + gap);
    if (y + barHeight > height - 8) return;
    group.add(
      new Konva.Rect({
        x: insetX,
        y,
        width: usableWidth * ratio,
        height: barHeight,
        fill: palette.foregroundSecondary,
        opacity,
        cornerRadius: barHeight / 2,
        listening: false,
      }),
    );
  });
}

function coverCrop(image: ImageBitmap, width: number, height: number, alignTop: boolean) {
  const sourceWidth = image.width;
  const sourceHeight = image.height;
  const targetAspect = width / height;
  const sourceAspect = sourceWidth / sourceHeight;
  if (sourceAspect > targetAspect) {
    const cropWidth = sourceHeight * targetAspect;
    return { x: (sourceWidth - cropWidth) / 2, y: 0, width: cropWidth, height: sourceHeight };
  }
  const cropHeight = sourceWidth / targetAspect;
  return {
    x: 0,
    y: alignTop ? 0 : (sourceHeight - cropHeight) / 2,
    width: sourceWidth,
    height: cropHeight,
  };
}
