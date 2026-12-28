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
  composeUrl: "https://mp.weixin.qq.com/",
  promptGuide:
    "WeChat Official Account long-form article. Craft a clear title (<=64 chars), 1-sentence digest (<=120 chars), scannable H2/H3 structure, short mobile-friendly paragraphs, bold key insights, blockquotes for cited material, and a grounded closing takeaway.",
});
