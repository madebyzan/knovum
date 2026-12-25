import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const douyinSpec = defineDestinationSpec({
  id: "douyin",
  region: "china",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsTitle: true,
  supportsVideo: true,
  scheduleConstraint: { minAheadMinutes: 120, maxAheadDays: 14 },
  maxTitleChars: 30,
  maxBodyChars: 1_000,
  maxTags: 5,
  maxImages: 2,
  maxImageBytes: 10 * PUBLISH_MB,
  maxVideoBytes: 2000 * PUBLISH_MB,
  recommendedRatios: ["3:4", "4:3", "9:16"],
  composeUrl: "https://creator.douyin.com/creator-micro/content/upload",
  promptGuide:
    "Douyin short-video post. Title <=30 chars, punchy and direct. Body <=1000 chars with conversational pacing; avoid external URLs or WeChat IDs. At most 5 topic hashtags (Douyin ignores tags beyond 5).",
});
