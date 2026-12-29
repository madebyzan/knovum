import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "../draft-state";
import { getPlatformSpec } from "./catalog";
import { measurePlatformTextLength, type PlatformDestinationSpec } from "./destination-spec";
import { collectScheduleIssues } from "./schedule-validation";

type PublishConstraintSeverity = "error" | "warning";

export interface PublishConstraintIssue {
  id: string;
  severity: PublishConstraintSeverity;
  code:
    | "empty-content"
    | "title-too-long"
    | "digest-too-long"
    | "body-too-long"
    | "thread-segment-too-long"
    | "too-many-tags"
    | "youtube-tags-too-long"
    | "too-many-images"
    | "image-too-large"
    | "image-aspect-mismatch"
    | "media-required"
    | "video-required"
    | "unsupported-table-formatting"
    | "video-needs-faststart"
    | "schedule-not-supported"
    | "schedule-x-thread-unsupported"
    | "schedule-too-soon"
    | "schedule-too-far";
  params: Record<string, string | number>;
}

const YOUTUBE_TOTAL_TAG_CHARS = 500;

function parseRatio(ratioText: string): number {
  const [wRaw, hRaw] = ratioText.split(":");
  const w = Number(wRaw);
  const h = Number(hRaw);
  return w > 0 && h > 0 ? w / h : 1;
}

function ratioMatchesAny(width: number, height: number, ratios: readonly string[]): boolean {
  if (width <= 0 || height <= 0 || ratios.length === 0) return true;
  const actual = width / height;
  return ratios.some((r) => {
    const target = parseRatio(r);
    return Math.abs(actual - target) / target <= 0.22;
  });
}

function collectBodyIssues(
  spec: PlatformDestinationSpec,
  payload: PublishDispatchPayload,
): PublishConstraintIssue[] {
  const issues: PublishConstraintIssue[] = [];
  if (spec.supportsThread && payload.threadItems.length > 0) {
    for (const [idx, seg] of payload.threadItems.entries()) {
      const len = measurePlatformTextLength(seg.text, spec);
      if (len > spec.maxBodyChars) {
        issues.push({
          id: `thread-over-${idx}`,
          severity: "error",
          code: "thread-segment-too-long",
          params: { index: idx + 1, actual: len, max: spec.maxBodyChars },
        });
      }
    }
    return issues;
  }
  const bodyText = spec.richFormat === "markdown" ? payload.bodyMarkdown : payload.plainText;
  const bodyLen = measurePlatformTextLength(bodyText, spec);
  if (bodyLen > spec.maxBodyChars) {
    issues.push({
      id: "body-too-long",
      severity: "error",
      code: "body-too-long",
      params: { actual: bodyLen, max: spec.maxBodyChars },
    });
  }
  return issues;
}

function collectTitleAndDigestIssues(
  spec: PlatformDestinationSpec,
  payload: PublishDispatchPayload,
): PublishConstraintIssue[] {
  const issues: PublishConstraintIssue[] = [];
  const titleLen = [...payload.title.trim()].length;
  if (spec.supportsTitle && spec.maxTitleChars > 0 && titleLen > spec.maxTitleChars) {
    issues.push({
      id: "title-too-long",
      severity: "error",
      code: "title-too-long",
      params: { actual: titleLen, max: spec.maxTitleChars },
    });
  }
  const digestLen = [...(payload.digest?.trim() ?? "")].length;
  if (spec.supportsDigest && spec.maxDigestChars > 0 && digestLen > spec.maxDigestChars) {
    issues.push({
      id: "digest-too-long",
      severity: "warning",
      code: "digest-too-long",
      params: { actual: digestLen, max: spec.maxDigestChars },
    });
  }
  return issues;
}

function collectTextIssues(
  spec: PlatformDestinationSpec,
  payload: PublishDispatchPayload,
  hasMedia: boolean,
): PublishConstraintIssue[] {
  const issues: PublishConstraintIssue[] = [];
  const hasText = spec.supportsThread
    ? payload.threadItems.some((item) => item.text.trim().length > 0)
    : payload.plainText.trim().length > 0 || payload.bodyMarkdown.trim().length > 0;
  if (!hasText && !hasMedia) {
    issues.push({ id: "empty-content", severity: "error", code: "empty-content", params: {} });
  }
  return [...issues, ...collectTitleAndDigestIssues(spec, payload), ...collectBodyIssues(spec, payload)];
}

function resolveMaxAssetBytes(isVideo: boolean, spec: PlatformDestinationSpec): number {
  if (!isVideo) return spec.maxImageBytes;
  return spec.maxVideoBytes > 0 ? spec.maxVideoBytes : 500 * 1024 * 1024;
}

function hasImageAspectMismatch(asset: StagedPublishAsset, spec: PlatformDestinationSpec): boolean {
  return Boolean(
    asset.width && asset.height && !ratioMatchesAny(asset.width, asset.height, spec.recommendedRatios),
  );
}

function formatAssetLabel(fileName: string): string {
  const cleaned = fileName.replace(/^(?:editor|staged|local|cover)-[0-9a-f-]{8,}-?/iu, "");
  if (cleaned && cleaned !== fileName && !/^\.[a-z0-9]+$/iu.test(cleaned)) return cleaned;
  return fileName.length > 22 ? `${fileName.slice(0, 12)}…${fileName.slice(-6)}` : fileName;
}

function checkSingleAsset(
  asset: StagedPublishAsset,
  spec: PlatformDestinationSpec,
): PublishConstraintIssue[] {
  const issues: PublishConstraintIssue[] = [];
  const isVideo = isVideoAsset(asset);
  const label = formatAssetLabel(asset.fileName);
  const maxBytes = resolveMaxAssetBytes(isVideo, spec);
  if (asset.byteSize > maxBytes) {
    issues.push({
      id: `img-size-${asset.assetId}`,
      severity: "error",
      code: "image-too-large",
      params: { name: label, maxMb: Math.round(maxBytes / (1024 * 1024)) },
    });
  }
  if (isVideo && asset.faststartOk === false) {
    issues.push({
      id: `video-faststart-${asset.assetId}`,
      severity: "warning",
      code: "video-needs-faststart",
      params: { name: label },
    });
  }
  if (!isVideo && hasImageAspectMismatch(asset, spec)) {
    issues.push({
      id: `img-ratio-${asset.assetId}`,
      severity: "warning",
      code: "image-aspect-mismatch",
      params: { name: label, recommended: spec.recommendedRatios.join(" / ") },
    });
  }
  return issues;
}

function collectAssetIssues(
  spec: PlatformDestinationSpec,
  assets: readonly StagedPublishAsset[],
): PublishConstraintIssue[] {
  const issues: PublishConstraintIssue[] = [];
  const videos = assets.filter(isVideoAsset);
  const images = assets.filter((asset) => !isVideoAsset(asset));

  if (spec.mediaMode === "video_required" && videos.length === 0) {
    issues.push({
      id: "video-required",
      severity: "error",
      code: "video-required",
      params: {},
    });
  } else if (spec.requiresMedia && assets.length === 0) {
    issues.push({
      id: "media-required",
      severity: "warning",
      code: "media-required",
      params: {},
    });
  }

  const maxAllowedImages =
    videos.length > 0 && spec.mediaMode !== "images_only" ? spec.maxVideoCovers : spec.maxImages;
  if (images.length > maxAllowedImages) {
    issues.push({
      id: "too-many-images",
      severity: "error",
      code: "too-many-images",
      params: { actual: images.length, max: maxAllowedImages },
    });
  }
  for (const asset of assets) issues.push(...checkSingleAsset(asset, spec));
  return issues;
}

export function validatePlatformDraft(
  platformId: SocialPlatformId,
  payload: PublishDispatchPayload,
  assets: readonly StagedPublishAsset[],
): PublishConstraintIssue[] {
  const spec = getPlatformSpec(platformId);
  const issues: PublishConstraintIssue[] = [
    ...collectTextIssues(spec, payload, assets.length > 0),
    ...collectAssetIssues(spec, assets),
    ...collectScheduleIssues(spec, payload),
  ];
  if (spec.maxTags > 0 && payload.tags.length > spec.maxTags) {
    issues.push({
      id: "too-many-tags",
      severity: "warning",
      code: "too-many-tags",
      params: { actual: payload.tags.length, max: spec.maxTags },
    });
  }
  if (platformId === "youtube" && payload.tags.length > 0) {
    const totalChars = payload.tags.join(",").length;
    if (totalChars > YOUTUBE_TOTAL_TAG_CHARS) {
      issues.push({
        id: "youtube-tags-too-long",
        severity: "warning",
        code: "youtube-tags-too-long",
        params: { actual: totalChars, max: YOUTUBE_TOTAL_TAG_CHARS },
      });
    }
  }
  if (spec.richFormat === "plain_text" && /^\|.+\|$/mu.test(payload.bodyMarkdown)) {
    issues.push({
      id: "unsupported-table",
      severity: "warning",
      code: "unsupported-table-formatting",
      params: {},
    });
  }
  return issues;
}
