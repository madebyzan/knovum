import { describe, expect, it } from "vitest";

import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import { computePublishKpiSummary, groupPublishRecordsByContent } from "../publish-grouping";
import { formatCompactMetric, formatMetricDelta } from "../publish-metrics-format";

function makeRecord(overrides: Partial<PublishRecord> = {}): PublishRecord {
  return {
    id: "pub-1",
    spaceId: "space-1",
    spaceTitle: "Research",
    platformId: "juejin",
    deliveryChannel: "browser_extension",
    status: "published",
    failureCategory: null,
    diagnostics: [],
    screenshotPath: null,
    contentHash: "hash-1",
    scheduledAt: null,
    payload: {
      title: "Architecture Deep Dive",
      subtitle: null,
      digest: null,
      bodyMarkdown: "# Body",
      bodyHtml: "<h1>Body</h1>",
      plainText: "Body",
      threadItems: [],
      tags: [],
      citations: [],
      themeId: null,
      coverAssetId: null,
      subreddit: null,
      scheduledAt: null,
      postMode: null,
      assetIds: [],
    },
    externalUrl: "https://juejin.cn/post/1",
    errorMessage: null,
    sources: [
      {
        nodeId: "node-1",
        sortOrder: 0,
        sourceKind: "markdown",
        sourceTitle: "Architecture Notes",
        includedEvidence: false,
        includedAssets: true,
        includedCitations: true,
        sourceUpdatedAt: 100,
        hasSourceDrift: false,
      },
    ],
    latestMetrics: {
      views: 1200,
      likes: 45,
      comments: 6,
      favorites: 18,
      shares: 3,
      viewsDelta: 250,
      likesDelta: 10,
      collectedAt: 2000,
    },
    hasSourceDrift: false,
    createdAt: 1000,
    updatedAt: 2000,
    publishedAt: 1500,
    ...overrides,
  };
}

describe("publish grouping and KPI summaries", () => {
  it("groups multi-platform records sharing the same source node and aggregates metrics", () => {
    const r1 = makeRecord({ id: "p1", platformId: "juejin", updatedAt: 2000 });
    const r2 = makeRecord({
      id: "p2",
      platformId: "xiaohongshu",
      hasSourceDrift: true,
      updatedAt: 3000,
      latestMetrics: {
        views: 3400,
        likes: 120,
        comments: 14,
        favorites: 80,
        shares: 12,
        viewsDelta: 600,
        likesDelta: 20,
        collectedAt: 3000,
      },
    });
    const r3 = makeRecord({
      id: "p3",
      platformId: "bilibili",
      status: "scheduled",
      scheduledAt: Date.now() + 7_200_000,
      sources: [
        {
          nodeId: "node-2",
          sortOrder: 0,
          sourceKind: "note",
          sourceTitle: "Launch Video Script",
          includedEvidence: false,
          includedAssets: true,
          includedCitations: false,
          sourceUpdatedAt: 100,
          hasSourceDrift: false,
        },
      ],
      latestMetrics: null,
      updatedAt: 4000,
    });

    const groups = groupPublishRecordsByContent([r1, r2, r3]);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.primaryNodeId).toBe("node-2");
    expect(groups[1]!.primaryNodeId).toBe("node-1");
    expect(groups[1]!.records).toHaveLength(2);
    expect(groups[1]!.totalViews).toBe(4600);
    expect(groups[1]!.viewsDelta).toBe(850);
    expect(groups[1]!.totalEngagement).toBe(298);
    expect(groups[1]!.hasSourceDrift).toBe(true);

    const kpi = computePublishKpiSummary([r1, r2, r3]);
    expect(kpi.publishedCount).toBe(2);
    expect(kpi.scheduledCount).toBe(1);
    expect(kpi.totalViews).toBe(4600);
    expect(kpi.viewsDelta).toBe(850);
    expect(kpi.totalEngagement).toBe(298);
    expect(kpi.nextScheduledAt).not.toBeNull();
  });

  it("formats compact metrics for Chinese and English locales", () => {
    expect(formatCompactMetric(12_500, "zh-CN")).toBe("1.3万");
    expect(formatCompactMetric(12_500, "en")).toBe("12.5K");
    expect(formatCompactMetric(null, "en")).toBe("—");
    expect(formatMetricDelta(320, "zh-CN")).toBe("+320");
    expect(formatMetricDelta(0, "zh-CN")).toBeNull();
  });
});
