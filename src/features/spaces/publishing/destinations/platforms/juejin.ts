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
  recommendedRatios: ["3:2", "16:9"],
  capabilities: { math: "latex", diagrams: "native", callouts: "blockquote" },
  composeUrl: "https://juejin.cn/editor/drafts/new?v=2",
  promptGuide:
    "Juejin high-bookmark engineering post. Algorithm rewards bookmarks, read completion, and technical comments. Open with the concrete failure mode, performance bottleneck, or architectural tradeoff—never 'With the rapid development of...'. Contrast naive intuition against the real root cause using verifiable metrics, code snippets, or Mermaid architecture diagrams from the source, include a sharp 'pitfalls & tradeoffs' section, and close with a real engineering tradeoff question.",
});
