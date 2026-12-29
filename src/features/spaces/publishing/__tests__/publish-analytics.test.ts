import { describe, expect, it } from "vitest";

import type { PublishMetricsDailyPoint } from "../../../../shared/contracts/generated/spaces/PublishMetricsDailyPoint";
import { buildOverviewDailySeries, computeEngagementRate, formatPercent } from "../publish-analytics";

describe("publish-analytics", () => {
  it("computes engagement rates and aggregates daily series per platform", () => {
    expect(computeEngagementRate(0, 10)).toBeNull();
    expect(computeEngagementRate(1000, 125)).toBeCloseTo(12.5);
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(12.56)).toBe("12.6%");

    const nowMs = new Date(2026, 11, 29, 12).getTime();
    const points: PublishMetricsDailyPoint[] = [
      {
        recordId: "r1",
        spaceId: "space-1",
        platformId: "juejin",
        day: "2026-12-28",
        views: 400,
        likes: 20,
        comments: 5,
        favorites: 0,
        shares: 0,
      },
      {
        recordId: "r1",
        spaceId: "space-1",
        platformId: "juejin",
        day: "2026-12-29",
        views: 1000,
        likes: 80,
        comments: 20,
        favorites: 0,
        shares: 0,
      },
      {
        recordId: "r2",
        spaceId: "space-1",
        platformId: "xiaohongshu",
        day: "2026-12-29",
        views: 500,
        likes: 60,
        comments: 15,
        favorites: 25,
        shares: 0,
      },
    ];

    const viewsSeries = buildOverviewDailySeries(points, "views", 14, nowMs);
    expect(viewsSeries.activeDayCount).toBe(2);
    expect(viewsSeries.platforms[0]?.platformId).toBe("juejin");
    expect(viewsSeries.platforms[0]?.total).toBe(1400);
    expect(viewsSeries.platforms[1]?.platformId).toBe("xiaohongshu");
    expect(viewsSeries.platforms[1]?.total).toBe(500);

    const engagementSeries = buildOverviewDailySeries(points, "engagement", 14, nowMs);
    expect(engagementSeries.platforms[0]?.platformId).toBe("juejin");
    expect(engagementSeries.platforms[0]?.total).toBe(125);
    expect(engagementSeries.platforms[1]?.platformId).toBe("xiaohongshu");
    expect(engagementSeries.platforms[1]?.total).toBe(100);
  });
});
