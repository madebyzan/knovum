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

export function isVisualRelatedNodePreview(item: RelatedNodePreview): item is VisualRelatedNodePreview {
  return (
    item.variant === "image" ||
    item.variant === "video" ||
    item.variant === "file-cover" ||
    item.variant === "website-cover"
  );
}

interface RelatedNodePreviewSources {
  readonly thumbnail?: string | undefined;
  readonly favicon?: string | undefined;
}

type ImageEditConfig = NonNullable<Extract<SpaceNodePayload, { kind: "image" }>["imageEdit"]>;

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

function resolveIntrinsicDimensions(data: SpaceNodePayload): { width: number; height: number } | undefined {
  if (data.kind !== "image" && data.kind !== "video" && data.kind !== "file") return undefined;
  const { intrinsicWidth: width, intrinsicHeight: height } = data;
  if (!isPositiveDimension(width) || !isPositiveDimension(height)) return undefined;
  return { width, height };
}

function resolveEditedImageRatio(width: number, height: number, edit: ImageEditConfig): number | undefined {
  const cropWidth = edit.crop ? edit.crop.width : 1;
  const cropHeight = edit.crop ? edit.crop.height : 1;
  const edited = rotatedImageSize(width * cropWidth, height * cropHeight, edit.rotation ?? 0);
  return edited.width > 0 && edited.height > 0 ? edited.width / edited.height : undefined;
}

function resolveIntrinsicRatio(data: SpaceNodePayload): number | undefined {
  const dims = resolveIntrinsicDimensions(data);
  if (!dims) return undefined;
  if (data.kind === "image" && data.imageEdit) {
    return resolveEditedImageRatio(dims.width, dims.height, data.imageEdit) ?? dims.width / dims.height;
  }
  return dims.width / dims.height;
}

function resolveMediaFraming(data: SpaceNodePayload, fallbackRatio?: number) {
  const rawRatio = resolveIntrinsicRatio(data);
  if (!rawRatio) return { aspectRatio: fallbackRatio, focalAnchor: "center" as const };
  return {
    aspectRatio: clamp(rawRatio, MIN_MEDIA_ASPECT_RATIO, MAX_MEDIA_ASPECT_RATIO),
    focalAnchor: (rawRatio < MIN_MEDIA_ASPECT_RATIO ? "top" : "center") as MediaFocalAnchor,
  };
}

function resolveWebsiteHost(data: SpaceNodePayload): string | undefined {
  if (!isSpaceWebsitePayload(data)) return undefined;
  try {
    const host = new URL(data.url).hostname.replace(/^www\./u, "");
    if (host) return host;
  } catch {
    // Fall through to saved siteName when URL parsing fails.
  }
  return data.siteName?.trim() || undefined;
}

function resolveDurationLabel(data: SpaceNodePayload): string | undefined {
  return isSpaceMediaPayload(data) && data.durationSeconds
    ? formatDurationMs(data.durationSeconds * 1000)
    : undefined;
}

function projectVisualPreview(
  base: RelatedNodePreviewBase,
  data: SpaceNodePayload,
  thumbnail: string,
): RelatedNodePreview | undefined {
  if (data.kind === "image") {
    return { ...base, variant: "image", thumbnail, ...resolveMediaFraming(data) };
  }
  if (data.kind === "video") {
    const framing = resolveMediaFraming(data, DEFAULT_VIDEO_ASPECT_RATIO);
    return {
      ...base,
      variant: "video",
      thumbnail,
      aspectRatio: framing.aspectRatio ?? DEFAULT_VIDEO_ASPECT_RATIO,
      focalAnchor: framing.focalAnchor,
      durationLabel: resolveDurationLabel(data),
    };
  }
  if (data.kind === "file") {
    const rawRatio = resolveIntrinsicRatio(data);
    return {
      ...base,
      variant: "file-cover",
      thumbnail,
      aspectRatio: rawRatio
        ? clamp(rawRatio, MIN_COVER_ASPECT_RATIO, MAX_COVER_ASPECT_RATIO)
        : DEFAULT_COVER_ASPECT_RATIO,
      focalAnchor: "top",
      pageCount: data.documentCoverage?.pageCount ?? undefined,
    };
  }
  return undefined;
}

function projectWebsitePreview(
  base: RelatedNodePreviewBase,
  data: SpaceNodePayload,
  snippet: string | undefined,
  sources: RelatedNodePreviewSources,
): WebsiteCoverRelatedNodePreview | WebsiteRelatedNodePreview {
  const thumbnail = sources.thumbnail || undefined;
  const favicon = sources.favicon || undefined;
  const domainLabel = resolveWebsiteHost(data);
  if (thumbnail) {
    return {
      ...base,
      variant: "website-cover",
      thumbnail,
      aspectRatio: WEBSITE_COVER_ASPECT_RATIO,
      focalAnchor: "center",
      favicon,
      domainLabel,
    };
  }
  return {
    ...base,
    variant: "website",
    favicon,
    domainLabel,
    excerpt: resolveRelatedNodeExcerpt(data, snippet),
  };
}

export function projectRelatedNodePreview(
  node: SpaceCanvasNode,
  snippet: string | undefined,
  sources: RelatedNodePreviewSources,
): RelatedNodePreview {
  const data = node.data;
  const base: RelatedNodePreviewBase = { id: node.id, node, title: data.title, kind: data.kind };
  const thumbnail = sources.thumbnail || undefined;
  const visual = thumbnail ? projectVisualPreview(base, data, thumbnail) : undefined;
  if (visual) return visual;
  if (data.kind === "website") return projectWebsitePreview(base, data, snippet, sources);
  if (data.kind === "audio") {
    return {
      ...base,
      variant: "audio",
      durationLabel: resolveDurationLabel(data),
      excerpt: resolveRelatedNodeExcerpt(data, snippet),
    };
  }
  return {
    ...base,
    variant: "document",
    excerpt: resolveRelatedNodeExcerpt(data, snippet),
    excerptKind: data.kind === "code" ? "code" : "prose",
  };
}
