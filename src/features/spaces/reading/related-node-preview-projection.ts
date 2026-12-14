import { clamp } from "es-toolkit";

import { formatDurationMs } from "../../../foundation/media/format-duration";
import { rotatedImageSize } from "../model/media/image-edit";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { isSpaceMediaPayload, isSpaceWebsitePayload } from "../model/nodes/capabilities";
import type { SpaceNodeKind, SpaceNodePayload } from "../model/nodes/node-payload";
import { resolveRelatedNodeExcerpt } from "./related-node-excerpt";

type MediaFocalAnchor = "top" | "center";
type ExcerptKind = "prose" | "code";

interface RelatedNodePreviewBase {
  readonly id: string;
  readonly node: SpaceCanvasNode;
  readonly title: string;
  readonly kind: SpaceNodeKind;
}

interface ImageRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "image";
  readonly thumbnail: string;
  readonly aspectRatio: number | undefined;
  readonly focalAnchor: MediaFocalAnchor;
}

interface VideoRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "video";
  readonly thumbnail: string;
  readonly aspectRatio: number;
  readonly focalAnchor: MediaFocalAnchor;
  readonly durationLabel: string | undefined;
}

interface FileCoverRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "file-cover";
  readonly thumbnail: string;
  readonly aspectRatio: number;
  readonly focalAnchor: "top";
  readonly pageCount: number | undefined;
}

interface WebsiteCoverRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "website-cover";
  readonly thumbnail: string;
  readonly aspectRatio: number;
  readonly focalAnchor: "center";
  readonly favicon: string | undefined;
  readonly domainLabel: string | undefined;
}

interface WebsiteRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "website";
  readonly favicon: string | undefined;
  readonly domainLabel: string | undefined;
  readonly excerpt: string | undefined;
}

interface AudioRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "audio";
  readonly durationLabel: string | undefined;
  readonly excerpt: string | undefined;
}

interface DocumentRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "document";
  readonly excerpt: string | undefined;
  readonly excerptKind: ExcerptKind;
}

type VisualRelatedNodePreview =
  | ImageRelatedNodePreview
  | VideoRelatedNodePreview
  | FileCoverRelatedNodePreview
  | WebsiteCoverRelatedNodePreview;

export type EditorialRelatedNodePreview =
  | WebsiteRelatedNodePreview
  | AudioRelatedNodePreview
  | DocumentRelatedNodePreview;

export type RelatedNodePreview = VisualRelatedNodePreview | EditorialRelatedNodePreview;

export function isVisualRelatedNodePreview(
  preview: RelatedNodePreview,
): preview is VisualRelatedNodePreview {
  return (
    preview.variant === "image" ||
    preview.variant === "video" ||
    preview.variant === "file-cover" ||
    preview.variant === "website-cover"
  );
}

interface RelatedNodePreviewSources {
  readonly thumbnail?: string | undefined;
  readonly favicon?: string | undefined;
}

type ImageEditSettings = NonNullable<Extract<SpaceNodePayload, { kind: "image" }>["imageEdit"]>;

const MIN_MEDIA_ASPECT_RATIO = 0.56;
const MAX_MEDIA_ASPECT_RATIO = 2.0;
const MIN_COVER_ASPECT_RATIO = 0.7;
const MAX_COVER_ASPECT_RATIO = 1.85;
const DEFAULT_VIDEO_ASPECT_RATIO = 16 / 10;
const DEFAULT_COVER_ASPECT_RATIO = 4 / 3;
const WEBSITE_COVER_ASPECT_RATIO = 1.91;

function isPositiveDimension(value: number | undefined): value is number {
  return typeof value === "number" && value > 0;
}

function resolveIntrinsicDimensions(
  payload: SpaceNodePayload,
): { width: number; height: number } | undefined {
  if (payload.kind !== "image" && payload.kind !== "video" && payload.kind !== "file") return undefined;
  const { intrinsicWidth: width, intrinsicHeight: height } = payload;
  if (!isPositiveDimension(width) || !isPositiveDimension(height)) return undefined;
  return { width, height };
}

function resolveEditedImageRatio(
  width: number,
  height: number,
  imageEdit: ImageEditSettings,
): number | undefined {
  const cropWidth = imageEdit.crop ? imageEdit.crop.width : 1;
  const cropHeight = imageEdit.crop ? imageEdit.crop.height : 1;
  const rotatedSize = rotatedImageSize(width * cropWidth, height * cropHeight, imageEdit.rotation ?? 0);
  return rotatedSize.width > 0 && rotatedSize.height > 0 ? rotatedSize.width / rotatedSize.height : undefined;
}

function resolveIntrinsicRatio(payload: SpaceNodePayload): number | undefined {
  const dimensions = resolveIntrinsicDimensions(payload);
  if (!dimensions) return undefined;
  if (payload.kind === "image" && payload.imageEdit) {
    return (
      resolveEditedImageRatio(dimensions.width, dimensions.height, payload.imageEdit) ??
      dimensions.width / dimensions.height
    );
  }
  return dimensions.width / dimensions.height;
}

function resolveMediaFraming(payload: SpaceNodePayload, fallbackRatio?: number) {
  const rawRatio = resolveIntrinsicRatio(payload);
  if (!rawRatio) return { aspectRatio: fallbackRatio, focalAnchor: "center" as const };
  return {
    aspectRatio: clamp(rawRatio, MIN_MEDIA_ASPECT_RATIO, MAX_MEDIA_ASPECT_RATIO),
    focalAnchor: (rawRatio < MIN_MEDIA_ASPECT_RATIO ? "top" : "center") as MediaFocalAnchor,
  };
}

function resolveWebsiteHost(payload: SpaceNodePayload): string | undefined {
  if (!isSpaceWebsitePayload(payload)) return undefined;
  try {
    const host = new URL(payload.url).hostname.replace(/^www\./u, "");
    if (host) return host;
  } catch {
    // Fall through to saved siteName when URL parsing fails.
  }
  return payload.siteName?.trim() || undefined;
}

function resolveDurationLabel(payload: SpaceNodePayload): string | undefined {
  return isSpaceMediaPayload(payload) && payload.durationSeconds
    ? formatDurationMs(payload.durationSeconds * 1000)
    : undefined;
}

function projectVisualPreview(
  basePreview: RelatedNodePreviewBase,
  payload: SpaceNodePayload,
  thumbnail: string,
): RelatedNodePreview | undefined {
  if (payload.kind === "image") {
    return { ...basePreview, variant: "image", thumbnail, ...resolveMediaFraming(payload) };
  }
  if (payload.kind === "video") {
    const framing = resolveMediaFraming(payload, DEFAULT_VIDEO_ASPECT_RATIO);
    return {
      ...basePreview,
      variant: "video",
      thumbnail,
      aspectRatio: framing.aspectRatio ?? DEFAULT_VIDEO_ASPECT_RATIO,
      focalAnchor: framing.focalAnchor,
      durationLabel: resolveDurationLabel(payload),
    };
  }
  if (payload.kind === "file") {
    const rawRatio = resolveIntrinsicRatio(payload);
    return {
      ...basePreview,
      variant: "file-cover",
      thumbnail,
      aspectRatio: rawRatio
        ? clamp(rawRatio, MIN_COVER_ASPECT_RATIO, MAX_COVER_ASPECT_RATIO)
        : DEFAULT_COVER_ASPECT_RATIO,
      focalAnchor: "top",
      pageCount: payload.documentCoverage?.pageCount ?? undefined,
    };
  }
  return undefined;
}

function projectWebsitePreview(
  basePreview: RelatedNodePreviewBase,
  payload: SpaceNodePayload,
  snippet: string | undefined,
  sources: RelatedNodePreviewSources,
): WebsiteCoverRelatedNodePreview | WebsiteRelatedNodePreview {
  const thumbnail = sources.thumbnail || undefined;
  const favicon = sources.favicon || undefined;
  const domainLabel = resolveWebsiteHost(payload);
  if (thumbnail) {
    return {
      ...basePreview,
      variant: "website-cover",
      thumbnail,
      aspectRatio: WEBSITE_COVER_ASPECT_RATIO,
      focalAnchor: "center",
      favicon,
      domainLabel,
    };
  }
  return {
    ...basePreview,
    variant: "website",
    favicon,
    domainLabel,
    excerpt: resolveRelatedNodeExcerpt(payload, snippet),
  };
}

export function projectRelatedNodePreview(
  node: SpaceCanvasNode,
  snippet: string | undefined,
  sources: RelatedNodePreviewSources,
): RelatedNodePreview {
  const payload = node.data;
  const basePreview: RelatedNodePreviewBase = {
    id: node.id,
    node,
    title: payload.title,
    kind: payload.kind,
  };
  const thumbnail = sources.thumbnail || undefined;
  const visualPreview = thumbnail ? projectVisualPreview(basePreview, payload, thumbnail) : undefined;
  if (visualPreview) return visualPreview;
  if (payload.kind === "website") return projectWebsitePreview(basePreview, payload, snippet, sources);
  if (payload.kind === "audio") {
    return {
      ...basePreview,
      variant: "audio",
      durationLabel: resolveDurationLabel(payload),
      excerpt: resolveRelatedNodeExcerpt(payload, snippet),
    };
  }
  return {
    ...basePreview,
    variant: "document",
    excerpt: resolveRelatedNodeExcerpt(payload, snippet),
    excerptKind: payload.kind === "code" ? "code" : "prose",
  };
}
