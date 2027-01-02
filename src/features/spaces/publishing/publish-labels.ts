import type { PublishDispatchStatus } from "../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { PlatformMediaMode, XAccountTier, XPostFormat } from "./destinations/destination-spec";
import type { PublishConstraintIssue } from "./destinations/validation";
import type { RichArticleCalloutLabels } from "./formatting/themes";

export const X_ACCOUNT_TIER_LABEL_KEYS: Record<XAccountTier, string> = {
  standard: "spaces.publishing.composer.xTiers.standard",
  premium: "spaces.publishing.composer.xTiers.premium",
};

export const X_POST_FORMAT_LABEL_KEYS: Record<XPostFormat, string> = {
  single: "spaces.publishing.composer.xFormats.single",
  thread: "spaces.publishing.composer.xFormats.thread",
};

/** True when the brand mark itself spells the platform name (e.g. X's 𝕏 glyph), avoiding "𝕏 X" stutter. */
export function isSelfNamedPlatformMark(platformId: SocialPlatformId): boolean {
  return platformId === "x";
}

const PUBLISH_MEDIA_LABEL_KEYS: Partial<Record<SocialPlatformId, string>> = {
  wechat_official: "spaces.publishing.media.articleCover",
  zhihu: "spaces.publishing.media.articleCover",
  juejin: "spaces.publishing.media.articleCover",
  csdn: "spaces.publishing.media.articleCover",
  xiaohongshu: "spaces.publishing.media.noteImages",
  instagram: "spaces.publishing.media.postMedia",
};

interface MediaStageCopyKeys {
  readonly headerKey: string;
  readonly emptyButtonKey: string;
  readonly addMoreKey: string;
  readonly replaceCoverKey: string;
  readonly coverBadgeKey: string | null;
}

interface MediaStageCopyParams {
  readonly platformId: SocialPlatformId;
  readonly mediaMode: PlatformMediaMode;
  readonly isVideoActive: boolean;
  readonly maxVideoCovers: number;
  readonly xPostFormat?: XPostFormat | undefined;
}

function resolveMediaHeaderKey(params: MediaStageCopyParams): string {
  const { platformId, mediaMode, isVideoActive, maxVideoCovers, xPostFormat } = params;
  if (platformId === "youtube") return "spaces.publishing.media.youtubeVideoAndThumbnail";
  if (mediaMode === "video_required") return "spaces.publishing.media.videoAndCover";
  if (isVideoActive) {
    return maxVideoCovers > 0 ? "spaces.publishing.media.videoAndCover" : "spaces.publishing.media.videoOnly";
  }
  if (platformId === "x") {
    return xPostFormat === "thread"
      ? "spaces.publishing.media.firstTweetMedia"
      : "spaces.publishing.media.attachments";
  }
  return PUBLISH_MEDIA_LABEL_KEYS[platformId] ?? "spaces.publishing.media.attachments";
}

function resolveCoverBadgeKey(params: MediaStageCopyParams): string | null {
  const { platformId, mediaMode, isVideoActive, maxVideoCovers } = params;
  if (isVideoActive) {
    if (maxVideoCovers <= 0) return null;
    return platformId === "youtube"
      ? "spaces.publishing.media.thumbnail"
      : "spaces.publishing.media.videoCover";
  }
  if (mediaMode === "images_only" || platformId === "xiaohongshu") {
    return "spaces.publishing.media.cover";
  }
  return null;
}

export function resolveMediaStageCopy(params: MediaStageCopyParams): MediaStageCopyKeys {
  const { platformId, mediaMode, isVideoActive } = params;
  const isYoutube = platformId === "youtube";
  const coverAction = isYoutube ? "spaces.publishing.media.addThumbnail" : "spaces.publishing.media.addCover";
  const nonVideoEmpty =
    mediaMode === "images_only" ? "spaces.publishing.media.addCover" : "spaces.publishing.media.addMedia";
  return {
    headerKey: resolveMediaHeaderKey(params),
    emptyButtonKey: isVideoActive ? coverAction : nonVideoEmpty,
    addMoreKey: isVideoActive ? coverAction : "spaces.publishing.media.addMedia",
    replaceCoverKey: isYoutube
      ? "spaces.publishing.media.replaceThumbnail"
      : "spaces.publishing.media.replaceCover",
    coverBadgeKey: resolveCoverBadgeKey(params),
  };
}

export function buildPublishCalloutLabels(t: (key: string) => string): RichArticleCalloutLabels {
  return {
    NOTE: t("spaces.publishing.composer.callouts.note"),
    TIP: t("spaces.publishing.composer.callouts.tip"),
    IMPORTANT: t("spaces.publishing.composer.callouts.important"),
    WARNING: t("spaces.publishing.composer.callouts.warning"),
    CAUTION: t("spaces.publishing.composer.callouts.caution"),
  };
}

export const PUBLISH_PLATFORM_LABEL_KEYS: Record<SocialPlatformId, string> = {
  wechat_official: "spaces.publishing.platforms.wechatOfficial",
  xiaohongshu: "spaces.publishing.platforms.xiaohongshu",
  zhihu: "spaces.publishing.platforms.zhihu",
  juejin: "spaces.publishing.platforms.juejin",
  csdn: "spaces.publishing.platforms.csdn",
  bilibili: "spaces.publishing.platforms.bilibili",
  douyin: "spaces.publishing.platforms.douyin",
  wechat_channels: "spaces.publishing.platforms.wechatChannels",
  x: "spaces.publishing.platforms.x",
  linkedin: "spaces.publishing.platforms.linkedin",
  reddit: "spaces.publishing.platforms.reddit",
  youtube: "spaces.publishing.platforms.youtube",
  instagram: "spaces.publishing.platforms.instagram",
};

export function platformLabelKey(platformId: SocialPlatformId): string {
  return PUBLISH_PLATFORM_LABEL_KEYS[platformId];
}

export const PUBLISH_CONSTRAINT_LABEL_KEYS: Record<PublishConstraintIssue["code"], string> = {
  "empty-content": "spaces.publishing.validation.emptyContent",
  "title-too-long": "spaces.publishing.validation.titleTooLong",
  "digest-too-long": "spaces.publishing.validation.digestTooLong",
  "body-too-long": "spaces.publishing.validation.bodyTooLong",
  "thread-segment-too-long": "spaces.publishing.validation.threadSegmentTooLong",
  "too-many-tags": "spaces.publishing.validation.tooManyTags",
  "youtube-tags-too-long": "spaces.publishing.validation.youtubeTagsTooLong",
  "too-many-images": "spaces.publishing.validation.tooManyImages",
  "image-too-large": "spaces.publishing.validation.imageTooLarge",
  "image-aspect-mismatch": "spaces.publishing.validation.imageAspectMismatch",
  "media-required": "spaces.publishing.validation.mediaRequired",
  "video-required": "spaces.publishing.validation.videoRequired",
  "unsupported-table-formatting": "spaces.publishing.validation.unsupportedTableFormatting",
  "video-needs-faststart": "spaces.publishing.validation.videoNeedsFaststart",
  "schedule-not-supported": "spaces.publishing.validation.scheduleNotSupported",
  "schedule-x-thread-unsupported": "spaces.publishing.validation.scheduleXThreadUnsupported",
  "schedule-too-soon": "spaces.publishing.validation.scheduleTooSoon",
  "schedule-too-far": "spaces.publishing.validation.scheduleTooFar",
};

export function countIssuesByPlatform(
  platforms: readonly SocialPlatformId[],
  issuesByPlatform: Partial<Record<SocialPlatformId, readonly PublishConstraintIssue[]>>,
): Partial<Record<SocialPlatformId, { errors: number; warnings: number }>> {
  const counts: Partial<Record<SocialPlatformId, { errors: number; warnings: number }>> = {};
  for (const id of platforms) {
    const list = issuesByPlatform[id] ?? [];
    counts[id] = {
      errors: list.filter((i) => i.severity === "error").length,
      warnings: list.filter((i) => i.severity === "warning").length,
    };
  }
  return counts;
}

export const PUBLISH_STATUS_LABEL_KEYS: Record<PublishDispatchStatus, string> = {
  draft: "spaces.publishing.statuses.draft",
  queued: "spaces.publishing.statuses.queued",
  preflight: "spaces.publishing.statuses.preflight",
  opening_browser: "spaces.publishing.statuses.openingBrowser",
  waiting_login: "spaces.publishing.statuses.waitingLogin",
  uploading_assets: "spaces.publishing.statuses.uploadingAssets",
  filling_content: "spaces.publishing.statuses.fillingContent",
  awaiting_upload: "spaces.publishing.statuses.awaitingUpload",
  verifying: "spaces.publishing.statuses.verifying",
  ready_to_publish: "spaces.publishing.statuses.readyToPublish",
  partial_filled: "spaces.publishing.statuses.partialFilled",
  scheduled: "spaces.publishing.statuses.scheduled",
  published: "spaces.publishing.statuses.published",
  failed: "spaces.publishing.statuses.failed",
  cancelled: "spaces.publishing.statuses.cancelled",
};

const TERMINAL_PUBLISH_STATUSES = new Set<PublishDispatchStatus>([
  "ready_to_publish",
  "partial_filled",
  "scheduled",
  "published",
  "failed",
  "cancelled",
]);

const SUCCESS_PUBLISH_STATUSES = new Set<PublishDispatchStatus>([
  "ready_to_publish",
  "scheduled",
  "published",
]);

export function isPublishStatusTerminal(status: PublishDispatchStatus): boolean {
  return TERMINAL_PUBLISH_STATUSES.has(status);
}

export function isPublishStatusInFlight(status: PublishDispatchStatus): boolean {
  return status !== "draft" && !TERMINAL_PUBLISH_STATUSES.has(status);
}

export function isPublishStatusSuccess(status: PublishDispatchStatus): boolean {
  return SUCCESS_PUBLISH_STATUSES.has(status);
}

export interface PublishStatusDisplay {
  readonly dotClass: string;
  readonly textClass: string;
  readonly badgeClass: string;
  readonly labelKey: string;
}

export function resolvePublishStatusDisplay(status: PublishDispatchStatus): PublishStatusDisplay {
  switch (status) {
    case "published":
      return {
        dotClass: "bg-fg-success",
        textClass: "text-fg-success",
        badgeClass: "bg-surface-success-subtle text-fg-success",
        labelKey: "spaces.publishing.statuses.published",
      };
    case "scheduled":
      return {
        dotClass: "bg-fg-accent",
        textClass: "text-fg-accent",
        badgeClass: "bg-surface-accent-subtle text-fg-accent",
        labelKey: "spaces.publishing.statuses.scheduled",
      };
    case "failed":
      return {
        dotClass: "bg-fg-danger",
        textClass: "text-fg-danger",
        badgeClass: "bg-surface-danger-subtle text-fg-danger",
        labelKey: "spaces.publishing.statuses.failed",
      };
    case "ready_to_publish":
    case "partial_filled":
      return {
        dotClass: "bg-fg-warning",
        textClass: "text-fg-warning",
        badgeClass: "bg-surface-warning-subtle text-fg-warning",
        labelKey: "spaces.publishing.center.shortStatuses.pending",
      };
    case "cancelled":
      return {
        dotClass: "bg-fg-tertiary",
        textClass: "text-fg-tertiary",
        badgeClass: "bg-surface-control text-fg-tertiary",
        labelKey: "spaces.publishing.statuses.cancelled",
      };
    default:
      return {
        dotClass: "bg-fg-accent",
        textClass: "text-fg-secondary",
        badgeClass: "bg-surface-control text-fg-secondary",
        labelKey: "spaces.publishing.center.shortStatuses.running",
      };
  }
}
