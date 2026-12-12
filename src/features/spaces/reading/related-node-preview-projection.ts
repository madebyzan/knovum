import { clamp } from "es-toolkit";

import { formatDurationMs } from "../../../foundation/media/format-duration";
import { fileExtension } from "../assets/file-presentation";
import { rotatedImageSize } from "../model/media/image-edit";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { isSpaceMediaPayload, isSpaceWebsitePayload } from "../model/nodes/capabilities";
import type { SpaceNodeKind, SpaceNodePayload } from "../model/nodes/node-payload";
import { resolveRelatedNodeExcerpt } from "./related-node-excerpt";

export type MediaFocalAnchor = "top" | "center";
export type ExcerptKind = "prose" | "code";

interface RelatedNodePreviewBase {
  readonly id: string;
  readonly node: SpaceCanvasNode;
  readonly title: string;
  readonly kind: SpaceNodeKind;
}

export interface ImageRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "image";
  readonly thumbnail: string;
  readonly aspectRatio: number | undefined;
  readonly focalAnchor: MediaFocalAnchor;
}

export interface VideoRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "video";
  readonly thumbnail: string;
  readonly aspectRatio: number;
  readonly focalAnchor: MediaFocalAnchor;
  readonly durationLabel: string | undefined;
}

export interface FileCoverRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "file-cover";
  readonly thumbnail: string;
  readonly aspectRatio: number;
  readonly formatLabel: string | undefined;
  readonly pageCount: number | undefined;
}

export interface WebsiteRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "website";
  readonly thumbnail: string | undefined;
  readonly favicon: string | undefined;
  readonly domainLabel: string | undefined;
  readonly excerpt: string | undefined;
}

export interface AudioRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "audio";
  readonly durationLabel: string | undefined;
  readonly excerpt: string | undefined;
}

export interface DocumentRelatedNodePreview extends RelatedNodePreviewBase {
  readonly variant: "document";
  readonly formatLabel: string | undefined;
  readonly pageCount: number | undefined;
  readonly excerpt: string | undefined;
  readonly excerptKind: ExcerptKind;
}

export type EditorialRelatedNodePreview =
  | FileCoverRelatedNodePreview
  | WebsiteRelatedNodePreview
  | AudioRelatedNodePreview
  | DocumentRelatedNodePreview;

export type RelatedNodePreview =
  | ImageRelatedNodePreview
  | VideoRelatedNodePreview
  | EditorialRelatedNodePreview;

export interface RelatedNodePreviewSources {
  readonly thumbnail?: string;
  readonly favicon?: string;
}

const MIN_MEDIA_ASPECT_RATIO = 0.56;
const MAX_MEDIA_ASPECT_RATIO = 2.0;
const MIN_COVER_ASPECT_RATIO = 0.72;
const MAX_COVER_ASPECT_RATIO = 1.85;
const WEBSITE_COVER_ASPECT_RATIO = 1.91;
const DEFAULT_VIDEO_ASPECT_RATIO = 16 / 10;
const DEFAULT_COVER_ASPECT_RATIO = 4 / 3;

const ESTIMATED_PREVIEW_HEIGHT_PX = {
  documentBase: 58,
  documentExcerpt: 90,
  audioBase: 68,
  audioExcerpt: 96,
  websiteFooter: 58,
  websiteTextOnly: 92,
  fileCoverFooter: 54,
} as const;

function resolveIntrinsicRatio(data: SpaceNodePayload): number | undefined {
  if (data.kind !== "image" && data.kind !== "video" && data.kind !== "file") return undefined;
  const { intrinsicWidth: width, intrinsicHeight: height } = data;
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  if (data.kind === "image" && data.imageEdit) {
    const { crop, rotation } = data.imageEdit;
    const edited = rotatedImageSize(width * (crop?.width ?? 1), height * (crop?.height ?? 1), rotation ?? 0);
    if (edited.width > 0 && edited.height > 0) return edited.width / edited.height;
  }
  return width / height;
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

function resolveFormatLabel(data: SpaceNodePayload): string | undefined {
  if (data.kind === "file") return fileExtension(data.fileName).toUpperCase() || undefined;
  if (data.kind === "code") return data.previewLanguage.trim() || undefined;
  return undefined;
}

function resolveDurationLabel(data: SpaceNodePayload): string | undefined {
  return isSpaceMediaPayload(data) && data.durationSeconds
    ? formatDurationMs(data.durationSeconds * 1000)
    : undefined;
}

export function projectRelatedNodePreview(
  node: SpaceCanvasNode,
  snippet: string | undefined,
  sources: RelatedNodePreviewSources,
): RelatedNodePreview {
  const data = node.data;
  const base: RelatedNodePreviewBase = { id: node.id, node, title: data.title, kind: data.kind };
  const thumbnail = sources.thumbnail || undefined;

  if (data.kind === "image" && thumbnail) {
    const framing = resolveMediaFraming(data);
    return { ...base, variant: "image", thumbnail, ...framing };
  }
  if (data.kind === "video" && thumbnail) {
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
  if (data.kind === "file" && thumbnail) {
    const rawRatio = resolveIntrinsicRatio(data);
    return {
      ...base,
      variant: "file-cover",
      thumbnail,
      aspectRatio: rawRatio
        ? clamp(rawRatio, MIN_COVER_ASPECT_RATIO, MAX_COVER_ASPECT_RATIO)
        : DEFAULT_COVER_ASPECT_RATIO,
      formatLabel: resolveFormatLabel(data),
      pageCount: data.documentCoverage?.pageCount ?? undefined,
    };
  }
  if (data.kind === "website") {
    return {
      ...base,
      variant: "website",
      thumbnail,
      favicon: sources.favicon || undefined,
      domainLabel: resolveWebsiteHost(data),
      excerpt: thumbnail ? undefined : resolveRelatedNodeExcerpt(data, snippet),
    };
  }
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
    formatLabel: resolveFormatLabel(data),
    pageCount: data.kind === "file" ? (data.documentCoverage?.pageCount ?? undefined) : undefined,
    excerpt: resolveRelatedNodeExcerpt(data, snippet),
    excerptKind: data.kind === "code" ? "code" : "prose",
  };
}

export function estimateRelatedPreviewHeight(
  preview: RelatedNodePreview | undefined,
  previewWidthPx: number,
): number {
  if (!preview) return ESTIMATED_PREVIEW_HEIGHT_PX.documentBase;
  switch (preview.variant) {
    case "image":
      return Math.round(previewWidthPx / (preview.aspectRatio ?? 1));
    case "video":
      return Math.round(previewWidthPx / preview.aspectRatio);
    case "file-cover":
      return Math.round(previewWidthPx / preview.aspectRatio) + ESTIMATED_PREVIEW_HEIGHT_PX.fileCoverFooter;
    case "website":
      if (preview.thumbnail) {
        return Math.round(previewWidthPx / WEBSITE_COVER_ASPECT_RATIO) + ESTIMATED_PREVIEW_HEIGHT_PX.websiteFooter;
      }
      return preview.excerpt ? ESTIMATED_PREVIEW_HEIGHT_PX.websiteTextOnly : ESTIMATED_PREVIEW_HEIGHT_PX.documentBase;
    case "audio":
      return preview.excerpt ? ESTIMATED_PREVIEW_HEIGHT_PX.audioExcerpt : ESTIMATED_PREVIEW_HEIGHT_PX.audioBase;
    case "document":
      return preview.excerpt ? ESTIMATED_PREVIEW_HEIGHT_PX.documentExcerpt : ESTIMATED_PREVIEW_HEIGHT_PX.documentBase;
  }
}
