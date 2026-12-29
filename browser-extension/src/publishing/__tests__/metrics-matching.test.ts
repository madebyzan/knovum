import { describe, expect, it } from "vitest";

import { getMetricsCollector } from "../metrics/collectors";
import {
  extractPlatformPostId,
  matchTargetsToPosts,
  normalizeTitleForMatch,
  parseMetricNumber,
} from "../metrics/matching";

describe("publish metrics matching", () => {
  it("parses localized numbers with Chinese and English units", () => {
    expect(parseMetricNumber(1280)).toBe(1280);
    expect(parseMetricNumber("1.2万")).toBe(12_000);
    expect(parseMetricNumber("3.5k")).toBe(3_500);
    expect(parseMetricNumber("3.5K views")).toBe(3_500);
    expect(parseMetricNumber("2,480")).toBe(2_480);
    expect(parseMetricNumber("5 bookmarks")).toBe(5);
    expect(parseMetricNumber("3 members")).toBe(3);
    expect(parseMetricNumber("10 weeks")).toBe(10);
    expect(parseMetricNumber("—")).toBeNull();
    expect(parseMetricNumber("")).toBeNull();
  });

  it("extracts canonical post IDs from platform URLs", () => {
    expect(extractPlatformPostId("bilibili", "https://www.bilibili.com/video/BV1xx411c7mD/")).toBe(
      "BV1xx411c7mD",
    );
    expect(
      extractPlatformPostId("xiaohongshu", "https://www.xiaohongshu.com/explore/67a1b2c3d4e5f60718293a4b"),
    ).toBe("67a1b2c3d4e5f60718293a4b");
    expect(extractPlatformPostId("juejin", "https://juejin.cn/post/7481234567890123456")).toBe(
      "7481234567890123456",
    );
    expect(extractPlatformPostId("youtube", "https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractPlatformPostId("x", "https://x.com/knovum/status/1899999999999999999")).toBe(
      "1899999999999999999",
    );
    expect(
      extractPlatformPostId("reddit", "https://www.reddit.com/r/LocalLLaMA/comments/1abc9xy/launch_post/"),
    ).toBe("1abc9xy");
    expect(
      extractPlatformPostId(
        "linkedin",
        "https://www.linkedin.com/feed/update/urn:li:activity:7301234567890123456/",
      ),
    ).toBe("7301234567890123456");

    for (const platformId of [
      "wechat_official",
      "xiaohongshu",
      "zhihu",
      "juejin",
      "csdn",
      "bilibili",
      "douyin",
      "wechat_channels",
      "x",
      "linkedin",
      "reddit",
      "youtube",
      "instagram",
    ]) {
      expect(getMetricsCollector(platformId)).toBeDefined();
    }
  });

  it("matches by URL ID first and falls back to normalized title + closest timestamp", () => {
    expect(normalizeTitleForMatch("月亮的小船 #睡前故事！")).toBe("月亮的小船");
    const matched = matchTargetsToPosts(
      "juejin",
      [
        {
          recordId: "r-url",
          spaceId: "s1",
          platformId: "juejin",
          title: "Completely Different Draft Title",
          externalUrl: "https://juejin.cn/post/111",
          status: "published",
          createdAt: 1000,
          scheduledAt: null,
        },
        {
          recordId: "r-title",
          spaceId: "s1",
          platformId: "juejin",
          title: "月亮的小船：睡前故事",
          externalUrl: null,
          status: "ready_to_publish",
          createdAt: 5000,
          scheduledAt: null,
        },
      ],
      [
        {
          postId: "111",
          title: "Updated Live Title",
          url: "https://juejin.cn/post/111",
          publishedAt: 1200,
          views: 420,
          likes: 30,
          comments: 4,
          favorites: 12,
          shares: null,
        },
        {
          postId: "222",
          title: "月亮的小船 睡前故事",
          url: "https://juejin.cn/post/222",
          publishedAt: 5200,
          views: 88,
          likes: 7,
          comments: 1,
          favorites: 3,
          shares: null,
        },
      ],
    );

    expect(matched).toHaveLength(2);
    expect(matched[0]).toMatchObject({
      recordId: "r-url",
      externalUrl: "https://juejin.cn/post/111",
      views: 420,
      likes: 30,
    });
    expect(matched[1]).toMatchObject({
      recordId: "r-title",
      externalUrl: "https://juejin.cn/post/222",
      views: 88,
      likes: 7,
    });
  });

  it("ignores older posts published well before an unlinked draft was created", () => {
    const draftCreatedAt = 1_750_000_000_000;
    const oldPostTime = draftCreatedAt - 2 * 60 * 60 * 1000;
    const matched = matchTargetsToPosts(
      "x",
      [
        {
          recordId: "r-new-draft",
          spaceId: "s1",
          platformId: "x",
          title: "每周复盘：产品进展总结",
          externalUrl: null,
          status: "ready_to_publish",
          createdAt: draftCreatedAt,
          scheduledAt: null,
        },
      ],
      [
        {
          postId: "1001",
          title: "每周复盘：产品进展总结 https://t.co/abc123",
          url: "https://x.com/zane/status/1001",
          publishedAt: oldPostTime,
          views: 500,
          likes: 20,
          comments: 3,
          favorites: 4,
          shares: 1,
        },
      ],
    );
    expect(matched).toHaveLength(0);
  });
});
