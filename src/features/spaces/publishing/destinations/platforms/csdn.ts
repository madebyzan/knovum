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
  capabilities: { math: "latex", diagrams: "native", callouts: "blockquote" },
  composeUrl: "https://editor.csdn.net/md/",
  promptGuide:
    "CSDN high-search & high-bookmark technical article. Distribution is driven by search intent and bookmark rate. Front-load a clear problem/keyword title, open with a direct TL;DR conclusion or comparison table readers can immediately apply, then walk through mechanism, concrete examples/code, and a crisp troubleshooting checklist.",
});
