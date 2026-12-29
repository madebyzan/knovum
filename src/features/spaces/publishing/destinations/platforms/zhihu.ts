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
  capabilities: { math: "latex", diagrams: "rasterize", callouts: "blockquote" },
  composeUrl: "https://zhuanlan.zhihu.com/write",
  promptGuide:
    "Zhihu column/answer. Readers upvote clarity, rigor, and non-obvious reasoning. State the core conclusion upfront, clarify where intuition or shallow takes fall short when the source supports it, then build a clean evidence chain with concrete numbers and clear structure. Calm, knowledgeable tone—zero hype, zero filler summary.",
});
