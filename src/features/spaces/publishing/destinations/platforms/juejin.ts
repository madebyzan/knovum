import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const juejinSpec = defineDestinationSpec({
  id: "juejin",
  region: "china",
  archetype: "long_article",
  richFormat: "markdown",
  supportsTitle: true,
  supportsDigest: true,
  maxTitleChars: 80,
  maxDigestChars: 100,
  maxBodyChars: 50_000,
  maxTags: 5,
  maxImages: 30,
  maxImageBytes: 10 * PUBLISH_MB,
  recommendedRatios: ["16:9", "4:3"],
  composeUrl: "https://juejin.cn/editor/drafts/new?v=2",
  promptGuide:
    "Juejin technical Markdown article. Clear engineering problem framing, architecture/implementation sections, fenced code blocks with language tags, concise takeaway list, and 100-char summary.",
});
