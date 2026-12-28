import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const bilibiliSpec = defineDestinationSpec({
  id: "bilibili",
  region: "china",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsTitle: true,
  supportsVideo: true,
  scheduleConstraint: { minAheadMinutes: 120, maxAheadDays: 15 },
  maxTitleChars: 80,
  maxBodyChars: 2_000,
  maxTags: 10,
  maxImages: 1,
  maxImageBytes: 10 * PUBLISH_MB,
  maxVideoBytes: 2000 * PUBLISH_MB,
  recommendedRatios: ["4:3", "16:9"],
  composeUrl: "https://member.bilibili.com/platform/upload/video/frame",
  promptGuide:
    "Bilibili video post. Title <=80 chars with strong curiosity or takeaway hook. Description <=2000 chars: concise opening summary, chapter timestamps/key points, and clean reference links. Provide up to 10 focused discovery tags (<=20 chars each).",
});
