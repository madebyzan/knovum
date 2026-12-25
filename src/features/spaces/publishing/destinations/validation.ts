import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "./catalog";
import { measurePlatformTextLength, type PlatformDestinationSpec } from "./destination-spec";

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
    | "xiaohongshu-needs-image"
    | "unsupported-table-formatting";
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

function collectTextIssues(
  spec: PlatformDestinationSpec,
  payload: PublishDispatchPayload,
  hasMedia: boolean,
): PublishConstraintIssue[] {
  const issues: PublishConstraintIssue[] = [];
  const hasText =
    payload.plainText.trim().length > 0 ||
    payload.bodyMarkdown.trim().length > 0 ||
    payload.threadItems.some((item) => item.text.trim().length > 0);
  if (!hasText && !hasMedia) {
    issues.push({ id: "empty-content", severity: "error", code: "empty-content", params: {} });
  }
  if (spec.supportsTitle && spec.maxTitleChars > 0) {
    const titleLen = payload.title.trim().length;
    if (titleLen > spec.maxTitleChars) {
      issues.push({
        id: "title-too-long",
        severity: "error",
        code: "title-too-long",
        params: { actual: titleLen, max: spec.maxTitleChars },
      });
    }
  }
  if (spec.supportsDigest && spec.maxDigestChars > 0 && payload.digest) {
    const digestLen = payload.digest.trim().length;
    if (digestLen > spec.maxDigestChars) {
      issues.push({
        id: "digest-too-long",
        severity: "warning",
        code: "digest-too-long",
        params: { actual: digestLen, max: spec.maxDigestChars },
      });
    }
  }
  return [...issues, ...collectBodyIssues(spec, payload)];
}

function checkSingleAsset(
  asset: StagedPublishAsset,
  spec: PlatformDestinationSpec,
): PublishConstraintIssue[] {
  const issues: PublishConstraintIssue[] = [];
  const isVideo = asset.kind === "video" || asset.mimeType.startsWith("video/");
  const maxBytes = isVideo
    ? spec.maxVideoBytes > 0
      ? spec.maxVideoBytes
      : 500 * 1024 * 1024
    : spec.maxImageBytes;
  if (asset.byteSize > maxBytes) {
    issues.push({
      id: `img-size-${asset.assetId}`,
      severity: "error",
      code: "image-too-large",
      params: { name: asset.fileName, maxMb: Math.round(maxBytes / (1024 * 1024)) },
    });
  }
  if (
    !isVideo &&
    asset.width &&
    asset.height &&
    !ratioMatchesAny(asset.width, asset.height, spec.recommendedRatios)
  ) {
    issues.push({
      id: `img-ratio-${asset.assetId}`,
      severity: "warning",
      code: "image-aspect-mismatch",
      params: { name: asset.fileName, recommended: spec.recommendedRatios.join(" / ") },
    });
  }
  return issues;
}

function collectAssetIssues(
  platformId: SocialPlatformId,
  spec: PlatformDestinationSpec,
  assets: readonly StagedPublishAsset[],
): PublishConstraintIssue[] {
  const issues: PublishConstraintIssue[] = [];
  if (platformId === "xiaohongshu" && assets.length === 0) {
    issues.push({
      id: "xiaohongshu-needs-image",
      severity: "warning",
      code: "xiaohongshu-needs-image",
      params: {},
    });
  }
  if (assets.length > spec.maxImages) {
    issues.push({
      id: "too-many-images",
      severity: "error",
      code: "too-many-images",
      params: { actual: assets.length, max: spec.maxImages },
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
    ...collectAssetIssues(platformId, spec, assets),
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
