import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const zhihuSpec = defineDestinationSpec({
  id: "zhihu",
  region: "china",
  archetype: "long_article",
  richFormat: "inline_html",
  supportsTitle: true,
  maxTitleChars: 100,
  maxBodyChars: 30_000,
  maxTags: 5,
  maxImages: 30,
  maxImageBytes: 10 * PUBLISH_MB,
  recommendedRatios: ["16:9", "4:3"],
  composeUrl: "https://zhuanlan.zhihu.com/write",
  promptGuide:
    "Zhihu column article. Lead with a strong thesis statement, use rigorous structured headings, concrete evidence blocks, clean code/math formatting where relevant, and explicit source attribution.",
});
