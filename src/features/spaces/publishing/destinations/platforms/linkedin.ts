import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const linkedinSpec = defineDestinationSpec({
  id: "linkedin",
  region: "international",
  archetype: "short_thread",
  richFormat: "plain_text",
  supportsVideo: true,
  maxBodyChars: 3_000,
  maxTags: 5,
  maxImages: 9,
  maxImageBytes: 10 * PUBLISH_MB,
  maxVideoBytes: 500 * PUBLISH_MB,
  recommendedRatios: ["4:5", "1:1", "16:9"],
  composeUrl: "https://www.linkedin.com/feed/?shareActive=true",
  buildWebIntentUrl: ({ plainText }) =>
    `https://www.linkedin.com/feed/?shareActive=true&mini=true&text=${encodeURIComponent(plainText.slice(0, 2900))}`,
  promptGuide:
    "LinkedIn post. Strong 2-line opening hook above the fold, airy short paragraphs, concrete takeaways or numbered lessons, professional non-hype voice, 3-5 relevant hashtags at the end.",
});
