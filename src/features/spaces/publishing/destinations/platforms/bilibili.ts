import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const bilibiliSpec = defineDestinationSpec({
  id: "bilibili",
  region: "china",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsTitle: true,
  mediaMode: "video_required",
  requiresMedia: true,
  maxVideoCovers: 1,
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
    "Bilibili high-triple (一键三连) video post. Algorithm rewards completion, coins/favorites, and danmaku/comment engagement. Title (<=80 chars) pairs hard substance with a sharp curiosity gap or reverse angle—never empty clickbait. Description opens with the core thesis/highlight, follows with crisp chaptered takeaways/timestamps, and closes with a concrete question for the comment section.",
});
