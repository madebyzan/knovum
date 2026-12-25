import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const instagramSpec = defineDestinationSpec({
  id: "instagram",
  region: "international",
  archetype: "visual_cards",
  richFormat: "plain_text",
  supportsVideo: true,
  scheduleConstraint: { minAheadMinutes: 20, maxAheadDays: 75 },
  maxBodyChars: 2_200,
  maxTags: 30,
  maxImages: 10,
  maxImageBytes: 20 * PUBLISH_MB,
  maxVideoBytes: 1024 * PUBLISH_MB,
  recommendedRatios: ["4:5", "16:9", "1:1", "9:16"],
  composeUrl: "https://www.instagram.com/",
  promptGuide:
    "Instagram Reels / Carousel post. Caption <=2200 chars with a crisp opening hook (first 125 chars show before fold). Do not rely on clickable body links; place relevant #hashtags cleanly at the end (<=30).",
});
