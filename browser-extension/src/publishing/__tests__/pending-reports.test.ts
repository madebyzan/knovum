import { afterEach, describe, expect, it, vi } from "vitest";

import {
  PENDING_REPORTS_KEY,
  readPendingPublishReports,
  type WatchedPublishTab,
} from "../completion/activity-store";
import { evaluateScheduledPageMatch, readScheduledListSnapshot } from "../completion/page-verifier";
import { flushPendingPublishReports, reportOrPersistVerifiedOutcome } from "../completion/pending-reports";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("CR-026: offline pending publish report persistence & non-X scheduled verification", () => {
  it("persists verified publish outcomes when desktop is offline and flushes them once reachable", async () => {
    const store = new Map<string, unknown>();
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi.fn<(key: string) => Promise<Record<string, unknown>>>(async (key) => ({
            [key]: store.get(key),
          })),
          set: vi.fn<(items: Record<string, unknown>) => Promise<void>>(async (items) => {
            for (const [k, v] of Object.entries(items)) store.set(k, v);
          }),
          remove: vi.fn<(key: string) => Promise<void>>(async (key) => {
            store.delete(key);
          }),
        },
      },
    });

    const config = { gatewayPort: 47821, token: "secret-token" };
    const entry: WatchedPublishTab = {
      tabId: 42,
      recordId: "rec-offline-1",
      platformId: "juejin",
      title: "Offline Recovery Post",
      matchText: "Offline Recovery Post",
      scheduledAt: null,
      initialUrl: "https://juejin.cn/editor/drafts/1",
      createdAt: Date.now() - 10_000,
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("ECONNREFUSED"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const reportedNow = await reportOrPersistVerifiedOutcome(
      config,
      entry,
      { status: "published", externalUrl: "https://juejin.cn/post/999" },
      Date.now(),
    );
    expect(reportedNow).toBe(false);
    expect(await readPendingPublishReports()).toHaveLength(1);
    expect(store.has(PENDING_REPORTS_KEY)).toBe(true);

    const flushed = await flushPendingPublishReports(config);
    expect(flushed).toBe(1);
    expect(await readPendingPublishReports()).toHaveLength(0);
    expect(store.has(PENDING_REPORTS_KEY)).toBe(false);
  });

  it("verifies non-X scheduled posts from creator list items without false positives", () => {
    expect(
      evaluateScheduledPageMatch(
        ["如何构建本地优先 AI 工作台\n定时发布 2026-11-05 18:00"],
        "如何构建本地优先 AI 工作台",
      ),
    ).toBe(true);
    expect(
      evaluateScheduledPageMatch(
        ["Local-First AI Workbench Launch\nScheduled · Nov 5, 2026"],
        "Local-First AI Workbench Launch",
      ),
    ).toBe(true);
    expect(
      evaluateScheduledPageMatch(
        ["如何构建本地优先 AI 工作台\n已发布 2026-11-05 18:00"],
        "如何构建本地优先 AI 工作台",
      ),
    ).toBe(false);
    expect(
      evaluateScheduledPageMatch(["另一篇定时视频\n定时发表 2026-11-05 18:00"], "如何构建本地优先 AI 工作台"),
    ).toBe(false);

    const fn = new Function(`return (${readScheduledListSnapshot.toString()})`)();
    expect(typeof fn).toBe("function");
  });
});
