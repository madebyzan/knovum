import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const csdnSpec = defineDestinationSpec({
  id: "csdn",
  region: "china",
  archetype: "long_article",
  richFormat: "markdown",
  supportsTitle: true,
  supportsDigest: true,
  maxTitleChars: 100,
  maxDigestChars: 256,
  maxBodyChars: 50_000,
  maxTags: 7,
  maxImages: 30,
  maxImageBytes: 10 * PUBLISH_MB,
  recommendedRatios: ["16:9", "4:3"],
  composeUrl: "https://editor.csdn.net/md/",
  promptGuide:
    "CSDN technical Markdown post. Structured tutorial/analysis headings, clear prerequisites/steps, fenced code snippets, concise summary, and search-friendly technical tags.",
});
