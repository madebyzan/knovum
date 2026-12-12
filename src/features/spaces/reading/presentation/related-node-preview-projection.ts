import { clamp } from "es-toolkit";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import { fileExtension } from "../../assets/file-presentation";
import { rotatedImageSize } from "../../model/media/image-edit";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceMediaPayload, isSpaceWebsitePayload } from "../../model/nodes/capabilities";
import type { SpaceNodeKind, SpaceNodePayload } from "../../model/nodes/node-payload";
import { truncateUtf16 } from "../../model/text";

export type RelatedNodePreviewVariant =
  | "image"
  | "video"
  | "file-cover"
  | "website"
  | "audio"
  | "document";

export interface RelatedNodePreview {
  readonly id: string;
  readonly node: SpaceCanvasNode;
  readonly variant: RelatedNodePreviewVariant;
  readonly title: string;
  readonly kind: SpaceNodeKind;
  readonly thumbnail: string | undefined;
  readonly favicon: string | undefined;
  readonly aspectRatio: number | undefined;
  readonly cropTop: boolean;
  readonly durationLabel: string | undefined;
  readonly domainLabel: string | undefined;
  readonly formatLabel: string | undefined;
  readonly metaBadge: string | undefined;
  readonly excerpt: string | undefined;
  readonly isCodeExcerpt: boolean;
}

export interface RelatedNodePreviewSources {
  readonly thumbnail?: string;
  readonly favicon?: string;
}

const MIN_MEDIA_RATIO = 0.56;
const MAX_MEDIA_RATIO = 2.0;
const MIN_COVER_RATIO = 0.72;
const MAX_COVER_RATIO = 1.85;
const WEBSITE_COVER_RATIO = 1.91;
const DEFAULT_VIDEO_RATIO = 16 / 10;
const DEFAULT_COVER_RATIO = 4 / 3;
const MAX_EXCERPT_LENGTH = 160;

const HEIGHT = {
  documentBase: 58,
  documentExcerpt: 90,
  audioBase: 68,
  audioExcerpt: 96,
  websiteFooter: 58,
  websiteTextOnly: 92,
  fileCoverFooter: 54,
} as const;

function resolvePreviewVariant(data: SpaceNodePayload, hasThumbnail: boolean): RelatedNodePreviewVariant {
  if (data.kind === "image" && hasThumbnail) return "image";
  if (data.kind === "video" && hasThumbnail) return "video";
  if (data.kind === "file" && hasThumbnail) return "file-cover";
  if (data.kind === "website") return "website";
  if (data.kind === "audio") return "audio";
  return "document";
}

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

function resolveFraming(variant: RelatedNodePreviewVariant, data: SpaceNodePayload, hasThumbnail: boolean) {
  if (variant === "image" || variant === "video") {
    const rawRatio = resolveIntrinsicRatio(data);
    if (!rawRatio) {
      return { aspectRatio: variant === "video" ? DEFAULT_VIDEO_RATIO : undefined, cropTop: false };
    }
    return {
      aspectRatio: clamp(rawRatio, MIN_MEDIA_RATIO, MAX_MEDIA_RATIO),
      cropTop: rawRatio < MIN_MEDIA_RATIO,
    };
  }
  if (variant === "file-cover") {
    const rawRatio = resolveIntrinsicRatio(data);
    return {
      aspectRatio: rawRatio ? clamp(rawRatio, MIN_COVER_RATIO, MAX_COVER_RATIO) : DEFAULT_COVER_RATIO,
      cropTop: true,
    };
  }
  if (variant === "website" && hasThumbnail) return { aspectRatio: WEBSITE_COVER_RATIO, cropTop: false };
  return { aspectRatio: undefined, cropTop: false };
}

function resolveDomainLabel(data: SpaceNodePayload): string | undefined {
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

function stripMarkdownSyntax(input: string): string {
  return input
    .replace(/!\[([^\]]*)\]\([^)]+\)/gu, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
    .replace(/```[\s\S]*?```/gu, " ")
    .replace(/`([^`]+)`/gu, "$1")
    .replace(/(^|\s)#{1,6}\s+/gu, "$1")
    .replace(/(^|\s)[>*+-]\s+/gu, "$1")
    .replace(/[*_~]+/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function cleanExcerptCandidate(raw: string | undefined, title: string, preserveCode: boolean): string | undefined {
  if (!raw) return undefined;
  const cleaned = preserveCode
    ? raw
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 3)
        .join("\n")
    : stripMarkdownSyntax(raw);
  if (!cleaned) return undefined;
  const trimmedTitle = title.trim();
  let deduped = cleaned;
  if (!preserveCode && trimmedTitle.length > 0) {
    const lowerClean = cleaned.toLowerCase();
    const lowerTitle = trimmedTitle.toLowerCase();
    if (lowerClean === lowerTitle) return undefined;
    if (lowerClean.startsWith(lowerTitle)) {
      deduped = cleaned.slice(trimmedTitle.length).replace(/^[\s:：\-—|·•]+/u, "").trim();
    }
  }
  return deduped ? truncateUtf16(deduped, MAX_EXCERPT_LENGTH) : undefined;
}

function resolveFallbackText(data: SpaceNodePayload): string | undefined {
  switch (data.kind) {
    case "website":
      return data.description || data.contentPreview;
    case "audio":
      return (
        data.mediaKnowledge?.insights?.summary ||
        data.mediaKnowledge?.transcript.segments[0]?.text ||
        data.previewText
      );
    case "note":
    case "text":
      return data.plainText;
    case "markdown":
      return data.text;
    case "file":
      return data.previewText || data.extractedText;
    case "code":
      return data.previewText;
    case "object":
      return data.summary;
    default:
      return undefined;
  }
}

function resolveExcerpt(
  variant: RelatedNodePreviewVariant,
  data: SpaceNodePayload,
  snippet: string | undefined,
  hasThumbnail: boolean,
): string | undefined {
  if (variant === "image" || variant === "video" || variant === "file-cover") return undefined;
  if (variant === "website" && hasThumbnail) return undefined;
  const preserveCode = data.kind === "code";
  return (
    cleanExcerptCandidate(snippet, data.title, preserveCode) ??
    cleanExcerptCandidate(resolveFallbackText(data), data.title, preserveCode)
  );
}

export function projectRelatedNodePreview(
  node: SpaceCanvasNode,
  snippet: string | undefined,
  sources: RelatedNodePreviewSources,
): RelatedNodePreview {
  const data = node.data;
  const thumbnail = sources.thumbnail || undefined;
  const hasThumbnail = Boolean(thumbnail);
  const variant = resolvePreviewVariant(data, hasThumbnail);
  const framing = resolveFraming(variant, data, hasThumbnail);
  const durationLabel =
    isSpaceMediaPayload(data) && data.durationSeconds
      ? formatDurationMs(data.durationSeconds * 1000)
      : undefined;
  const metaBadge =
    data.kind === "file" && data.documentCoverage?.pageCount
      ? `${data.documentCoverage.pageCount}p`
      : undefined;

  return {
    id: node.id,
    node,
    variant,
    title: data.title,
    kind: data.kind,
    thumbnail: variant === "audio" || variant === "document" ? undefined : thumbnail,
    favicon: variant === "website" ? sources.favicon || undefined : undefined,
    aspectRatio: framing.aspectRatio,
    cropTop: framing.cropTop,
    durationLabel,
    domainLabel: resolveDomainLabel(data),
    formatLabel: resolveFormatLabel(data),
    metaBadge,
    excerpt: resolveExcerpt(variant, data, snippet, hasThumbnail),
    isCodeExcerpt: data.kind === "code",
  };
}

export function estimateRelatedPreviewHeight(
  preview: RelatedNodePreview | undefined,
  previewWidthPx: number,
): number {
  if (!preview) return HEIGHT.documentBase;
  if (preview.variant === "image" || preview.variant === "video") {
    const ratio = preview.aspectRatio ?? (preview.variant === "video" ? DEFAULT_VIDEO_RATIO : 1);
    return Math.round(previewWidthPx / ratio);
  }
  if (preview.variant === "file-cover") {
    return Math.round(previewWidthPx / (preview.aspectRatio ?? DEFAULT_COVER_RATIO)) + HEIGHT.fileCoverFooter;
  }
  if (preview.variant === "website") {
    if (preview.thumbnail) return Math.round(previewWidthPx / WEBSITE_COVER_RATIO) + HEIGHT.websiteFooter;
    return preview.excerpt ? HEIGHT.websiteTextOnly : HEIGHT.documentBase;
  }
  if (preview.variant === "audio") {
    return preview.excerpt ? HEIGHT.audioExcerpt : HEIGHT.audioBase;
  }
  return preview.excerpt ? HEIGHT.documentExcerpt : HEIGHT.documentBase;
}
