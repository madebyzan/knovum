import type { PublishDispatchStatus } from "../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { VisualCardTemplateId } from "./cards/card-templates";
import type { PublishConstraintIssue } from "./destinations/validation";
import type { RichArticleCalloutLabels } from "./formatting/themes";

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

export const PUBLISH_CARD_TEMPLATE_LABEL_KEYS: Record<VisualCardTemplateId, string> = {
  "minimal-paper": "spaces.publishing.cards.templates.minimalPaper",
  "editorial-bold": "spaces.publishing.cards.templates.editorialBold",
  "knowledge-grid": "spaces.publishing.cards.templates.knowledgeGrid",
  "dark-slate": "spaces.publishing.cards.templates.darkSlate",
};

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
  "xiaohongshu-needs-image": "spaces.publishing.validation.xiaohongshuNeedsImage",
  "unsupported-table-formatting": "spaces.publishing.validation.unsupportedTableFormatting",
  "video-needs-faststart": "spaces.publishing.validation.videoNeedsFaststart",
  "schedule-not-supported": "spaces.publishing.validation.scheduleNotSupported",
  "schedule-x-thread-unsupported": "spaces.publishing.validation.scheduleXThreadUnsupported",
  "schedule-too-soon": "spaces.publishing.validation.scheduleTooSoon",
  "schedule-too-far": "spaces.publishing.validation.scheduleTooFar",
};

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
