import { defineDestinationSpec, PUBLISH_MB } from "../destination-spec";

export const redditSpec = defineDestinationSpec({
  id: "reddit",
  region: "international",
  archetype: "short_thread",
  richFormat: "markdown",
  supportsTitle: true,
  supportsSubreddit: true,
  supportsVideo: true,
  maxTitleChars: 300,
  maxBodyChars: 40_000,
  maxTags: 0,
  maxImages: 20,
  maxImageBytes: 20 * PUBLISH_MB,
  maxVideoBytes: 500 * PUBLISH_MB,
  recommendedRatios: ["16:9", "4:3", "1:1"],
  composeUrl: "https://www.reddit.com/submit",
  buildWebIntentUrl: ({ title, plainText, subreddit }) => {
    const prefix = subreddit?.trim()
      ? `https://www.reddit.com/r/${encodeURIComponent(subreddit.trim().replace(/^r\//u, ""))}/submit`
      : "https://www.reddit.com/submit";
    return `${prefix}?title=${encodeURIComponent(title.slice(0, 300))}&text=${encodeURIComponent(plainText.slice(0, 4000))}`;
  },
  promptGuide:
    "Reddit discussion post. Clear, non-promotional title (<=300 chars), substantive Markdown body with context, key findings, citations where verified, and an open question inviting thoughtful discussion.",
});
