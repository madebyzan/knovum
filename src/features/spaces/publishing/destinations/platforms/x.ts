import { defineDestinationSpec, PUBLISH_MB, truncateCodePoints } from "../destination-spec";

export const xSpec = defineDestinationSpec({
  id: "x",
  region: "international",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsThread: false,
  mediaMode: "video_or_images",
  scheduleConstraint: { minAheadMinutes: 5, maxAheadDays: 540, singlePostOnly: true },
  maxBodyChars: 280,
  maxTags: 3,
  maxImages: 4,
  maxImageBytes: 5 * PUBLISH_MB,
  maxVideoBytes: 500 * PUBLISH_MB,
  recommendedRatios: ["16:9", "1:1", "4:5"],
  weightedCjk: true,
  urlWeight: 23,
  composeUrl: "https://x.com/compose/post",
  buildWebIntentUrl: ({ plainText, postMode }) =>
    postMode === "article"
      ? "https://x.com/compose/articles"
      : `https://x.com/intent/tweet?text=${encodeURIComponent(truncateCodePoints(plainText, 280))}`,
  promptGuide:
    "X (Twitter) single standalone post. Distill the sharpest concrete claim, contrast, or number from the source into ONE crisp post within 280 weighted chars (CJK=2, URL=23). Never split into a thread.",
});
