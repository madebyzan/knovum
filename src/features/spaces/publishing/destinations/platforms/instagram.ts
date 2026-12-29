import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const instagramSpec = defineDestinationSpec({
  id: "instagram",
  region: "international",
  archetype: "image_feed",
  richFormat: "plain_text",
  mediaMode: "video_with_cover_or_images",
  requiresMedia: true,
  maxVideoCovers: 1,
  scheduleConstraint: { minAheadMinutes: 20, maxAheadDays: 75 },
  maxBodyChars: 2_200,
  maxTags: 30,
  maxImages: 10,
  maxImageBytes: 20 * PUBLISH_MB,
  maxVideoBytes: 1024 * PUBLISH_MB,
  recommendedRatios: ["4:5", "16:9", "1:1", "9:16"],
  capabilities: { externalLinks: "strip_url" },
  composeUrl: "https://www.instagram.com/",
  promptGuide:
    "Instagram high-save carousel/Reels post. Algorithm rewards saves, shares via DM, and swipe completion. First 125 chars (before fold) must deliver an unmistakable hook or relatable contrast. Keep caption concise, human, and rhythmic without clickable link expectations; end with a natural save/share cue and crisp hashtags.",
});
