import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const douyinSpec = defineDestinationSpec({
  id: "douyin",
  region: "china",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsTitle: true,
  mediaMode: "video_required",
  requiresMedia: true,
  maxVideoCovers: 2,
  scheduleConstraint: { minAheadMinutes: 120, maxAheadDays: 14 },
  maxTitleChars: 30,
  maxBodyChars: 1_000,
  maxTags: 5,
  maxImages: 2,
  maxImageBytes: 10 * PUBLISH_MB,
  maxVideoBytes: 2000 * PUBLISH_MB,
  recommendedRatios: ["3:4", "4:3", "9:16"],
  capabilities: { externalLinks: "strip_url" },
  composeUrl: "https://creator.douyin.com/creator-micro/content/upload",
  promptGuide:
    "Douyin high-completion short-video post. Algorithm rewards 3-second retention, completion rate, and comment debate. Title (<=30 chars) must hit a sharp contrast or curiosity gap. Write the body/script in short, punchy spoken sentences with a 3-second reverse-expectation hook, concrete proof points, zero essay phrasing, and zero off-platform URLs or WeChat handles (strictly demoted). Max 5 sharp topic tags.",
});
