import { describe, expect, it } from "vitest";

import type { PublishRecordSummary } from "../../publishing/gateway-api";
import {
  filterPublishRecords,
  formatCompactCount,
  formatEngagementRate,
  formatRelativeTime,
  formatShortTimestamp,
  isSafeHttpUrl,
} from "../publish-presentation";

function makeRecord(overrides: Partial<PublishRecordSummary> = {}): PublishRecordSummary {
  return {
    recordId: "rec-1",
    spaceId: "space-1",
    spaceTitle: "Inbox",
    platformId: "juejin",
    deliveryChannel: "browser_extension",
    status: "published",
    title: "Specification-Driven Development",
    externalUrl: "https://juejin.cn/post/123",
    scheduledAt: null,
    publishedAt: 1_700_000_000_000,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    latestMetrics: null,
    ...overrides,
  };
}

describe("publish-presentation", () => {
  it("formats compact counts and engagement rates via Intl", () => {
    expect(formatCompactCount(0)).toBe("0");
    expect(formatCompactCount(12)).toBe("12");
    expect(formatCompactCount(12_500)).toBe("12.5K");
    expect(formatCompactCount(1_000_000)).toBe("1M");
    expect(formatEngagementRate(0, 5)).toBe("0.0%");
    expect(formatEngagementRate(200, 15)).toBe("7.5%");
  });

  it("filters records by status while excluding actively watched tabs", () => {
    const records = [
      makeRecord({ recordId: "r-pub", status: "published" }),
      makeRecord({ recordId: "r-sched", status: "scheduled" }),
      makeRecord({ recordId: "r-draft", status: "ready_to_publish" }),
      makeRecord({ recordId: "r-watched", status: "ready_to_publish" }),
    ];
    const watched = new Set(["r-watched"]);

    expect(filterPublishRecords(records, watched, "all").map((r) => r.recordId)).toEqual([
      "r-pub",
      "r-sched",
      "r-draft",
    ]);
    expect(filterPublishRecords(records, watched, "published").map((r) => r.recordId)).toEqual(["r-pub"]);
    expect(filterPublishRecords(records, watched, "scheduled").map((r) => r.recordId)).toEqual(["r-sched"]);
    expect(filterPublishRecords(records, watched, "draft").map((r) => r.recordId)).toEqual(["r-draft"]);
  });

  it("validates external URL schemes and formats timestamps", () => {
    expect(isSafeHttpUrl("https://juejin.cn/post/1")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl(null)).toBe(false);
    expect(formatRelativeTime(100_000, 120_000)).toBe("just now");
    expect(formatRelativeTime(100_000, 100_000 + 5 * 60_000)).toBe("5m ago");
    expect(formatRelativeTime(100_000, 100_000 + 3 * 3_600_000)).toBe("3h ago");
    expect(formatShortTimestamp(1_700_000_000_000)).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}$/u);
  });
});
