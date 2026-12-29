import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const wechatOfficialSpec = defineDestinationSpec({
  id: "wechat_official",
  region: "china",
  archetype: "long_article",
  richFormat: "inline_html",
  supportsTitle: true,
  supportsDigest: true,
  maxTitleChars: 64,
  maxDigestChars: 120,
  maxBodyChars: 20_000,
  maxTags: 5,
  maxImages: 20,
  maxImageBytes: 10 * PUBLISH_MB,
  recommendedRatios: ["2.35:1", "16:9", "4:3"],
  capabilities: {
    math: "unicode",
    diagrams: "rasterize",
    callouts: "styled",
    externalLinks: "footnotes",
  },
  composeUrl: "https://mp.weixin.qq.com/",
  promptGuide:
    "WeChat Official Account long-form article. Readers share articles that clarify something complex or articulate an insight they want peers to see. Open directly with the strongest tension, concrete finding, or scene—never abstract preamble. Make every H2/H3 carry a clear point of view rather than a vague topic label. Keep paragraphs mobile-paced (2-4 lines) with natural rhythm, specific evidence from the source, and a clean resonant closing.",
});
