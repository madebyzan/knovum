import { defineDestinationSpec, PUBLISH_MB, truncateCodePoints } from "../destination-spec";

export const xSpec = defineDestinationSpec({
  id: "x",
  region: "international",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsThread: true,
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
  buildWebIntentUrl: ({ plainText }) =>
    `https://x.com/intent/tweet?text=${encodeURIComponent(truncateCodePoints(plainText, 280))}`,
  promptGuide:
    "X (Twitter) post or thread. Tweet 1 must work completely standalone—lead with the sharpest concrete claim, contrast, or number from the source (never 'Here is a thread' or '1/10'). Keep every tweet within 280 weighted chars (CJK=2, URL=23) with one distinct point per tweet, tight cadence, and a clean closing insight.",
});
