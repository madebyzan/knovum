import { describe, expect, it } from "vitest";

import { filterEmojiCatalog } from "../emoji-catalog";

describe("filterEmojiCatalog", () => {
  it("returns curated frequent emojis when query is empty", () => {
    const items = filterEmojiCatalog("");
    expect(items.length).toBeGreaterThan(10);
    expect(items[0]?.shortcode).toBe("sparkles");
  });

  it("matches by English shortcode and Chinese keyword", () => {
    const rocket = filterEmojiCatalog("rocket");
    expect(rocket.some((entry) => entry.emoji === "🚀")).toBe(true);

    const chinese = filterEmojiCatalog("灵感");
    expect(chinese.some((entry) => entry.emoji === "💡")).toBe(true);
  });
});
