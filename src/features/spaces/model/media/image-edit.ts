import { clamp } from "es-toolkit";

import type { SpaceImagePayload } from "../nodes/node-payload";

export type ImageEdit = NonNullable<SpaceImagePayload["imageEdit"]>;
export type ImageAdjustments = ImageEdit["adjustments"];
export type ImageCrop = ImageEdit["crop"];

export interface ImagePixelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function defaultImageEdit(): ImageEdit {
  return {
    version: 1,
    crop: { x: 0, y: 0, width: 1, height: 1 },
    rotation: 0,
    flipHorizontal: false,
    flipVertical: false,
    adjustments: {
      exposure: 0,
      contrast: 0,
      highlights: 0,
      shadows: 0,
      whites: 0,
      blacks: 0,
      saturation: 0,
      warmth: 0,
      sharpness: 0,
      vignette: 0,
      vibrance: 0,
      tint: 0,
      clarity: 0,
      grain: 0,
      softLight: 0,
      glow: 0,
    },
  };
}

export function imageEditOf(data: SpaceImagePayload): ImageEdit {
  return data.imageEdit ?? defaultImageEdit();
}

/** True when an image carries no crop, rotation, flip, or tonal adjustments and can render directly. */
export function isIdentityImageEdit(edit: ImageEdit): boolean {
  return (
    edit.rotation === 0 &&
    !edit.flipHorizontal &&
    !edit.flipVertical &&
    edit.crop.x === 0 &&
    edit.crop.y === 0 &&
    edit.crop.width === 1 &&
    edit.crop.height === 1 &&
    Object.values(edit.adjustments).every((value) => value === 0)
  );
}

export function centeredCrop(sourceAspect: number, targetAspect: number): ImageCrop {
  if (sourceAspect > targetAspect) {
    const width = targetAspect / sourceAspect;
    return { x: (1 - width) / 2, y: 0, width, height: 1 };
  }
  const height = sourceAspect / targetAspect;
  return { x: 0, y: (1 - height) / 2, width: 1, height };
}

export function resizeCrop(crop: ImageCrop, width: number, height: number): ImageCrop {
  const nextWidth = clamp(width, 0.01, 1);
  const nextHeight = clamp(height, 0.01, 1);
  return {
    x: clamp(crop.x + (crop.width - nextWidth) / 2, 0, 1 - nextWidth),
    y: clamp(crop.y + (crop.height - nextHeight) / 2, 0, 1 - nextHeight),
    width: nextWidth,
    height: nextHeight,
  };
}

interface CropPixelSizeInput {
  crop: ImageCrop;
  sourceWidth: number;
  sourceHeight: number;
  axis: "width" | "height";
  pixels: number;
}

export function scaleCropToPixelSize(input: CropPixelSizeInput): ImageCrop {
  const { crop, sourceWidth, sourceHeight, axis, pixels } = input;
  const current = axis === "width" ? crop.width * sourceWidth : crop.height * sourceHeight;
  const factor = Math.max(
    Math.max(0.01 / crop.width, 0.01 / crop.height),
    Math.min(Math.min(1 / crop.width, 1 / crop.height), pixels / current),
  );
  return resizeCrop(crop, crop.width * factor, crop.height * factor);
}

export function nextQuarterTurn(rotation: ImageEdit["rotation"]): ImageEdit["rotation"] {
  return (rotation + 90) % 360;
}

export function rotatedImageSize(width: number, height: number, rotation: number) {
  const radians = (rotation * Math.PI) / 180;
  const cosine = Math.abs(Math.cos(radians));
  const sine = Math.abs(Math.sin(radians));
  return { width: width * cosine + height * sine, height: width * sine + height * cosine };
}
