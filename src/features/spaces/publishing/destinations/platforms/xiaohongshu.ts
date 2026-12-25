import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const xiaohongshuSpec = defineDestinationSpec({
  id: "xiaohongshu",
  region: "china",
  archetype: "visual_cards",
  richFormat: "plain_text",
  supportsTitle: true,
  supportsCards: true,
  supportsVideo: true,
  scheduleConstraint: { minAheadMinutes: 60, maxAheadDays: 14 },
  maxTitleChars: 20,
  maxBodyChars: 1_000,
  maxTags: 10,
  maxImages: 18,
  maxImageBytes: 20 * PUBLISH_MB,
  maxVideoBytes: 500 * PUBLISH_MB,
  recommendedRatios: ["3:4", "4:5", "1:1"],
  composeUrl: "https://creator.xiaohongshu.com/publish/publish?from=tab_switch&target=image",
  promptGuide:
    "Xiaohongshu visual knowledge note. Title MUST be <=20 Chinese chars with high clarity. Body <=1000 chars with crisp bullet lines and conversational pacing. Always populate ===CARDS=== with 4-6 concise 3:4 knowledge slides (Slide 1 = Cover hook, middle slides = 1 core insight each, final slide = takeaway/source).",
});
