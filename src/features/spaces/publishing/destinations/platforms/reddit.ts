import { defineDestinationSpec, PUBLISH_MB, truncateCodePoints } from "../destination-spec";

export const redditSpec = defineDestinationSpec({
  id: "reddit",
  region: "international",
  archetype: "short_thread",
  richFormat: "markdown",
  supportsTitle: true,
  supportsSubreddit: true,
  mediaMode: "video_or_images",
  maxTitleChars: 300,
  maxBodyChars: 40_000,
  maxTags: 0,
  maxImages: 20,
  maxImageBytes: 20 * PUBLISH_MB,
  maxVideoBytes: 500 * PUBLISH_MB,
  recommendedRatios: ["16:9", "4:3", "1:1"],
  capabilities: { math: "unicode", diagrams: "rasterize", callouts: "blockquote" },
  composeUrl: "https://www.reddit.com/submit",
  buildWebIntentUrl: ({ title, plainText, subreddit }) => {
    const prefix = subreddit?.trim()
      ? `https://www.reddit.com/r/${encodeURIComponent(subreddit.trim().replace(/^r\//u, ""))}/submit`
      : "https://www.reddit.com/submit";
    return `${prefix}?title=${encodeURIComponent(truncateCodePoints(title, 300))}&text=${encodeURIComponent(truncateCodePoints(plainText, 4000))}`;
  },
  promptGuide:
    "Reddit high-upvote discussion post. Redditors immediately downvote marketing fluff or AI cadence. Write like a candid practitioner sharing concrete findings with peers: specific, non-clickbait title with real numbers/context; open with the exact finding and methodology; state limitations and counter-arguments honestly; use clean Markdown tables/bullets; end with a genuine, specific question that invites debate.",
});
