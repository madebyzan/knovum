import { defineDestinationSpec, PUBLISH_MB, truncateCodePoints } from "../destination-spec";

export const linkedinSpec = defineDestinationSpec({
  id: "linkedin",
  region: "international",
  archetype: "short_thread",
  richFormat: "plain_text",
  mediaMode: "video_or_images",
  maxBodyChars: 3_000,
  maxTags: 5,
  maxImages: 9,
  maxImageBytes: 10 * PUBLISH_MB,
  maxVideoBytes: 500 * PUBLISH_MB,
  recommendedRatios: ["4:5", "1:1", "16:9"],
  composeUrl: "https://www.linkedin.com/feed/?shareActive=true",
  buildWebIntentUrl: ({ plainText }) =>
    `https://www.linkedin.com/feed/?shareActive=true&mini=true&text=${encodeURIComponent(truncateCodePoints(plainText, 2900))}`,
  promptGuide:
    "LinkedIn high-reach operator post. Algorithm rewards 'See more' expansion, dwell time, and thoughtful peer comments. First 2 lines (before the fold) must create genuine intellectual tension—challenge a lazy industry consensus using a real data point or observation from the source. Use crisp 1-2 line paragraphs, lived practitioner voice (zero motivational clichés, zero corporate buzzwords), concrete lessons, and end with a sharp peer question + 3-5 relevant hashtags.",
});
