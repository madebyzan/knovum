import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const xiaohongshuSpec = defineDestinationSpec({
  id: "xiaohongshu",
  region: "china",
  archetype: "image_feed",
  richFormat: "plain_text",
  supportsTitle: true,
  mediaMode: "video_with_cover_or_images",
  requiresMedia: true,
  maxVideoCovers: 1,
  scheduleConstraint: { minAheadMinutes: 60, maxAheadDays: 14 },
  maxTitleChars: 20,
  maxBodyChars: 1_000,
  maxTags: 10,
  maxImages: 18,
  maxImageBytes: 20 * PUBLISH_MB,
  maxVideoBytes: 500 * PUBLISH_MB,
  recommendedRatios: ["3:4", "4:5", "1:1"],
  capabilities: { externalLinks: "strip_url" },
  composeUrl: "https://creator.xiaohongshu.com/publish/publish?from=tab_switch&target=image",
  promptGuide:
    "Xiaohongshu knowledge/lifestyle note. Distribution rewards saves, swipe-through, and genuine comments. Title (<=20 Chinese chars) should combine clear reader value or contrast with natural search terms—specific, never clickbait. Write in direct, human peer voice (short scannable lines, concrete numbers/takeaways, zero essay cadence, zero off-platform links/funnels).",
});
