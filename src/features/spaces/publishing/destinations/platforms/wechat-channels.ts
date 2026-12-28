import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const wechatChannelsSpec = defineDestinationSpec({
  id: "wechat_channels",
  region: "china",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsTitle: true,
  supportsVideo: true,
  scheduleConstraint: { minAheadMinutes: 60, maxAheadDays: 30 },
  maxTitleChars: 16,
  maxBodyChars: 1_000,
  maxTags: 8,
  maxImages: 2,
  maxImageBytes: 10 * PUBLISH_MB,
  maxVideoBytes: 2000 * PUBLISH_MB,
  recommendedRatios: ["3:4", "4:3"],
  composeUrl: "https://channels.weixin.qq.com/platform/post/create",
  promptGuide:
    "WeChat Channels video post. Short title MUST be 6-16 chars. Description <=1000 chars, clear and conversational without external URLs or off-platform funnel language. Include 3-6 relevant #topic tags.",
});
