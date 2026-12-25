import type { PublishDispatchStatus } from "../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { VisualCardTemplateId } from "./cards/card-templates";
import type { PublishConstraintIssue } from "./destinations/validation";
import type { RichArticleThemeId } from "./formatting/themes";

export const PUBLISH_PLATFORM_LABEL_KEYS: Record<SocialPlatformId, string> = {
  wechat_official: "spaces.publishing.platforms.wechatOfficial",
  xiaohongshu: "spaces.publishing.platforms.xiaohongshu",
  zhihu: "spaces.publishing.platforms.zhihu",
  juejin: "spaces.publishing.platforms.juejin",
  csdn: "spaces.publishing.platforms.csdn",
  x: "spaces.publishing.platforms.x",
  linkedin: "spaces.publishing.platforms.linkedin",
  reddit: "spaces.publishing.platforms.reddit",
  youtube: "spaces.publishing.platforms.youtube",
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

export const PUBLISH_ARTICLE_THEME_LABEL_KEYS: Record<RichArticleThemeId, string> = {
  "editorial-minimal": "spaces.publishing.composer.themes.editorialMinimal",
  "tech-indigo": "spaces.publishing.composer.themes.techIndigo",
  "warm-paper": "spaces.publishing.composer.themes.warmPaper",
  "graphite-mono": "spaces.publishing.composer.themes.graphiteMono",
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
};

export const PUBLISH_STATUS_LABEL_KEYS: Record<PublishDispatchStatus, string> = {
  draft: "spaces.publishing.statuses.draft",
  queued: "spaces.publishing.statuses.queued",
  opening_browser: "spaces.publishing.statuses.openingBrowser",
  waiting_login: "spaces.publishing.statuses.waitingLogin",
  filling_content: "spaces.publishing.statuses.fillingContent",
  uploading_assets: "spaces.publishing.statuses.uploadingAssets",
  ready_to_publish: "spaces.publishing.statuses.readyToPublish",
  published: "spaces.publishing.statuses.published",
  fallback_copied: "spaces.publishing.statuses.fallbackCopied",
  failed: "spaces.publishing.statuses.failed",
  cancelled: "spaces.publishing.statuses.cancelled",
};
