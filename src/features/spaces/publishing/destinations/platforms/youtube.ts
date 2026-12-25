import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const youtubeSpec = defineDestinationSpec({
  id: "youtube",
  region: "international",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsTitle: true,
  supportsVideo: true,
  scheduleConstraint: { minAheadMinutes: 15, maxAheadDays: 365 },
  maxTitleChars: 100,
  maxBodyChars: 5_000,
  maxTags: 15,
  maxImages: 1,
  maxImageBytes: 2 * PUBLISH_MB,
  maxVideoBytes: 500 * PUBLISH_MB,
  recommendedRatios: ["16:9", "9:16"],
  composeUrl: "https://studio.youtube.com/",
  promptGuide:
    "YouTube video & community post. Compelling <=100-char title with high click clarity, concise hook in the first 2 lines of the description/post body before fold, chapter/key takeaways, and relevant discovery tags.",
});
