import { afterEach, describe, expect, it, vi } from "vitest";

import type { StoredGatewayConfig } from "../../gateway/client";
import { fetchPublishRecords, triggerPublishMetricsSync } from "../gateway-api";

const CONFIG: StoredGatewayConfig = {
  gatewayPort: 45123,
  token: "test-token",
  clientName: "Chrome",
};

describe("publish gateway records & metrics sync API", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches canonical publish records feed from desktop gateway", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          overview: {
            totalCount: 1,
            publishedCount: 1,
            scheduledCount: 0,
            draftCount: 0,
            totalViews: 12,
            viewsDelta: 9,
            totalEngagement: 0,
            lastSyncedAt: 1_700_000_000_000,
          },
          records: [
            {
              recordId: "rec-1",
              spaceId: "space-1",
              spaceTitle: "收集箱",
              platformId: "juejin",
              deliveryChannel: "browser_extension",
              status: "published",
              title: "Specification-Driven Development",
              externalUrl: "https://juejin.cn/post/77245778471172997",
              scheduledAt: null,
              publishedAt: 1_700_000_000_000,
              createdAt: 1_700_000_000_000,
              updatedAt: 1_700_000_000_000,
              latestMetrics: {
                views: 12,
                likes: 0,
                comments: 0,
                favorites: 0,
                shares: 0,
                viewsDelta: 9,
                likesDelta: 0,
                collectedAt: 1_700_000_100_000,
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const feed = await fetchPublishRecords(CONFIG, { limit: 20, platformId: "juejin" });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:45123/api/v1/publish/records?limit=20&platformId=juejin",
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer test-token" }) }),
    );
    expect(feed.overview.totalViews).toBe(12);
    expect(feed.records).toHaveLength(1);
    expect(feed.records[0]?.title).toBe("Specification-Driven Development");
  });

  it("throws explicit gateway error instead of returning fake empty data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ message: "Bridge unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await expect(fetchPublishRecords(CONFIG)).rejects.toThrow("Bridge unauthorized");
  });

  it("triggers metrics sync via desktop gateway and returns update", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          update: {
            syncId: "msync-1",
            phase: "queued",
            targetCount: 2,
            updatedCount: 0,
            errorMessage: null,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const update = await triggerPublishMetricsSync(CONFIG);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:45123/api/v1/publish/metrics/sync",
      expect.objectContaining({ method: "POST" }),
    );
    expect(update.syncId).toBe("msync-1");
    expect(update.phase).toBe("queued");
  });
});
