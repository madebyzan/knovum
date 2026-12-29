import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const wechatChannelsSpec = defineDestinationSpec({
  id: "wechat_channels",
  region: "china",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsTitle: true,
  mediaMode: "video_required",
  requiresMedia: true,
  maxVideoCovers: 2,
  scheduleConstraint: { minAheadMinutes: 60, maxAheadDays: 30 },
  maxTitleChars: 16,
  maxBodyChars: 1_000,
  maxTags: 8,
  maxImages: 2,
  maxImageBytes: 10 * PUBLISH_MB,
  maxVideoBytes: 2000 * PUBLISH_MB,
  recommendedRatios: ["3:4", "4:3"],
  capabilities: { externalLinks: "strip_url" },
  composeUrl: "https://channels.weixin.qq.com/platform/post/create",
  promptGuide:
    "WeChat Channels high-share video post. Distribution is driven by social endorsement (friends liking/forwarding). Short title MUST be 6-16 chars with unmistakable clarity and share-worthiness. Open description with the core practical takeaway or surprising fact right away in grounded, relatable language that someone feels smart forwarding to peers/family; zero off-platform funnel wording.",
});
