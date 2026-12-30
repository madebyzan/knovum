import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const youtubeSpec = defineDestinationSpec({
  id: "youtube",
  region: "international",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsTitle: true,
  mediaMode: "video_required",
  requiresMedia: true,
  maxVideoCovers: 1,
  scheduleConstraint: { minAheadMinutes: 15, maxAheadDays: 365 },
  maxTitleChars: 100,
  maxBodyChars: 5_000,
  maxTags: 15,
  maxImages: 1,
  maxImageBytes: 2 * PUBLISH_MB,
  maxVideoBytes: 500 * PUBLISH_MB,
  recommendedRatios: ["16:9", "9:16"],
  composeUrl: "https://www.youtube.com/upload",
  promptGuide:
    "YouTube high-CTR & high-retention post. Title (<=100 chars) creates an authentic curiosity gap backed by concrete value from the source. First 2 lines of the description (above the 'Show more' fold) must immediately reinforce the core payoff without repeating the title verbatim, followed by scannable key takeaways/chapters and grounded references.",
});
