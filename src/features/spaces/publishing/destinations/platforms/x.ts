import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const xSpec = defineDestinationSpec({
  id: "x",
  region: "international",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsThread: true,
  supportsVideo: true,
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
    `https://x.com/intent/tweet?text=${encodeURIComponent(plainText.slice(0, 280))}`,
  promptGuide:
    "X (Twitter) post or thread. Each tweet MUST fit within 280 weighted chars (CJK counts as 2, URLs count as 23). If the idea needs multiple points, populate ===THREAD=== with 2-6 sharp tweets separated by ---TWEET---, starting with a strong hook and ending with a clear takeaway/source.",
});
