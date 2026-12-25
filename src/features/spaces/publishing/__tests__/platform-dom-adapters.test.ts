import { describe, expect, it, vi } from "vitest";

import {
  ALL_PLATFORM_ADAPTERS,
  getPlatformAdapterV2,
} from "../../../../../browser-extensions/knovum-publish/src/adapters/registry";
import type { BrowserDriver } from "../../../../../browser-extensions/knovum-publish/src/drivers/driver-contract";
import type {
  AdapterAsset,
  AdapterJob,
  AdapterPlatformId,
  JobProgressReport,
} from "../../../../../browser-extensions/knovum-publish/src/engine/adapter-contract";
import { toBeijingTime } from "../../../../../browser-extensions/knovum-publish/src/engine/editor-strategies";
import { runPublishAdapterV2 } from "../../../../../browser-extensions/knovum-publish/src/engine/runner";

const ALL_13_PLATFORMS: readonly AdapterPlatformId[] = [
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
];

function makeJob(platformId: AdapterPlatformId, assets: readonly AdapterAsset[] = []): AdapterJob {
  return {
    recordId: `pub-${platformId}`,
    platformId,
    payload: {
      title: "Knovum Knowledge Post",
      subtitle: "Subtitle",
      digest: "Concise digest",
      bodyMarkdown: "## Heading\n\nFormatted markdown body.",
      bodyHtml: "<section><h2>Heading</h2><p>Formatted HTML body.</p></section>",
      plainText: "Formatted plain body.",
      threadItems: [
        { id: "seg-1", text: "Tweet 1 of 2", assetIds: [] },
        { id: "seg-2", text: "Tweet 2 of 2", assetIds: [] },
      ],
      tags: ["knovum", "knowledge"],
      themeId: "knovum-editorial",
      coverAssetId: null,
      subreddit: "LocalLLaMA",
      scheduledAt: null,
      postMode: null,
      assetIds: [],
    },
    assets,
  };
}

function mockEvaluate(fn: (tabId: string, expr: string) => Promise<unknown>): BrowserDriver["evaluate"] {
  const spy = vi.fn<(tabId: string, expr: string) => Promise<unknown>>(fn);
  return spy as unknown as BrowserDriver["evaluate"];
}

function mockWaitFor(fn: () => Promise<unknown>): BrowserDriver["waitFor"] {
  const spy = vi.fn<() => Promise<unknown>>(fn);
  return spy as unknown as BrowserDriver["waitFor"];
}

function createMockDriver(overrides: Partial<BrowserDriver> = {}): BrowserDriver {
  return {
    createTab: vi.fn<BrowserDriver["createTab"]>(async () => "tab-1"),
    getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
      id: "tab-1",
      url: "https://example.com/editor",
      title: "Editor",
    })),
    navigate: vi.fn<BrowserDriver["navigate"]>(async () => undefined),
    activateTab: vi.fn<BrowserDriver["activateTab"]>(async () => undefined),
    withFocus: (async (_tabId, fn) => fn()) as BrowserDriver["withFocus"],
    closeTab: vi.fn<BrowserDriver["closeTab"]>(async () => undefined),
    evaluate: mockEvaluate(async () => true),
    waitFor: mockWaitFor(async () => true),
    setFiles: vi.fn<BrowserDriver["setFiles"]>(async () => undefined),
    insertText: vi.fn<BrowserDriver["insertText"]>(async () => undefined),
    typeLines: vi.fn<BrowserDriver["typeLines"]>(async () => undefined),
    pressKey: vi.fn<BrowserDriver["pressKey"]>(async () => undefined),
    typeDigits: vi.fn<BrowserDriver["typeDigits"]>(async () => undefined),
    dispatchEditCommand: vi.fn<BrowserDriver["dispatchEditCommand"]>(async () => undefined),
    click: vi.fn<BrowserDriver["click"]>(async () => true),
    hover: vi.fn<BrowserDriver["hover"]>(async () => true),
    fireMouseSeq: vi.fn<BrowserDriver["fireMouseSeq"]>(async () => true),
    writeHostClipboard: vi.fn<BrowserDriver["writeHostClipboard"]>(async () => true),
    restoreHostClipboard: vi.fn<BrowserDriver["restoreHostClipboard"]>(async () => undefined),
    captureScreenshot: vi.fn<BrowserDriver["captureScreenshot"]>(async () => "ZmFrZS1qcGVn"),
    detach: vi.fn<BrowserDriver["detach"]>(async () => undefined),
    ...overrides,
  };
}

describe("Controller-Driven CDP Publishing v2 Engine & 13 Platform Adapters", () => {
  it("registers all 13 platform adapters with unique IDs and valid compose URLs", () => {
    expect(ALL_PLATFORM_ADAPTERS.length).toBe(13);
    for (const id of ALL_13_PLATFORMS) {
      const adapter = getPlatformAdapterV2(id);
      expect(adapter).toBeDefined();
      const url = adapter!.composeUrl(makeJob(id));
      expect(url.startsWith("https://")).toBe(true);
    }
  });

  it("redirects WeChat Official Account from homepage with token to appmsg_edit_v2 and pastes via host clipboard", async () => {
    let currentUrl = "https://mp.weixin.qq.com/cgi-bin/home?t=home/index&token=987654321&lang=zh_CN";
    const clipboardCalls: Array<{ html: string | null; plain: string }> = [];
    const editCommands: string[] = [];

    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({ id: "tab-1", url: currentUrl, title: "WeChat" })),
      navigate: vi.fn<BrowserDriver["navigate"]>(async (_tabId, url) => {
        currentUrl = url;
      }),
      writeHostClipboard: vi.fn<BrowserDriver["writeHostClipboard"]>(async (html, plain) => {
        clipboardCalls.push({ html, plain });
        return true;
      }),
      dispatchEditCommand: vi.fn<BrowserDriver["dispatchEditCommand"]>(async (_tabId, cmd) => {
        editCommands.push(cmd);
      }),
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes(".login_frame")) return false;
        if (expr.includes(".title-editor__input .ProseMirror")) return false;
        if (expr.includes("?.value ??")) {
          return expr.includes("#js_description") ? "Concise digest" : "Knovum Knowledge Post";
        }
        if (expr.includes("badAsset")) {
          return { text: "Formatted HTML body. Formatted plain body.", blocks: 2, badAsset: false };
        }
        return true;
      }),
    });

    const reports: JobProgressReport[] = [];
    const outcome = await runPublishAdapterV2({
      driver,
      adapter: getPlatformAdapterV2("wechat_official")!,
      job: makeJob("wechat_official"),
      readAssetBase64: async () => null,
      report: (r) => {
        reports.push(r);
      },
      readyTimeoutMs: 2_000,
    });

    expect(currentUrl).toContain("appmsg_edit_v2");
    expect(currentUrl).toContain("token=987654321");
    expect(clipboardCalls.length).toBe(1);
    expect(clipboardCalls[0]!.html).toContain("Formatted HTML body.");
    expect(editCommands).toContain("paste");
    expect(driver.restoreHostClipboard).toHaveBeenCalled();
    expect(driver.captureScreenshot).toHaveBeenCalled();
    expect(outcome.status).toBe("ready_to_publish");
    expect(driver.click).not.toHaveBeenCalled();
  });

  it("reports selector_changed (not login) when logged in but editor readyExpr never appears", async () => {
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://zhuanlan.zhihu.com/write",
        title: "Zhihu",
      })),
      evaluate: mockEvaluate(async () => false),
    });

    const outcome = await runPublishAdapterV2({
      driver,
      adapter: getPlatformAdapterV2("zhihu")!,
      job: makeJob("zhihu"),
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 1_000,
    });

    expect(outcome.status).toBe("failed");
    expect(outcome.failureCategory).toBe("selector_changed");
  });

  it("reports partial_filled when host clipboard staging fails instead of faking success via innerHTML", async () => {
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://zhuanlan.zhihu.com/write",
        title: "Zhihu",
      })),
      writeHostClipboard: vi.fn<BrowserDriver["writeHostClipboard"]>(async () => false),
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes(".SignFlow")) return false;
        if (expr.includes("?.value ??")) return "Knovum Knowledge Post";
        return true;
      }),
    });

    const outcome = await runPublishAdapterV2({
      driver,
      adapter: getPlatformAdapterV2("zhihu")!,
      job: makeJob("zhihu"),
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(outcome.status).toBe("partial_filled");
    expect(outcome.diagnostics?.some((d) => d.field === "body" && d.status === "mismatch")).toBe(true);
  });

  it("uses zero-copy localPath setFiles for Bilibili video and verifies Quill description", async () => {
    const job = makeJob("bilibili", [
      {
        assetId: "vid-1",
        fileName: "episode.mp4",
        mimeType: "video/mp4",
        localPath: "/tmp/episode.mp4",
        byteSize: 500_000_000,
      },
    ]);
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://member.bilibili.com/platform/upload/video/frame",
        title: "Bilibili",
      })),
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes("?.value ??")) return "Knovum Knowledge Post";
        if (expr.includes("__quill")) return 42;
        if (expr.includes("label-item-v2-content")) return ["knovum", "knowledge"];
        if (expr.includes("svg.close")) return 0;
        return true;
      }),
    });

    const outcome = await runPublishAdapterV2({
      driver,
      adapter: getPlatformAdapterV2("bilibili")!,
      job,
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(driver.setFiles).toHaveBeenCalledWith("tab-1", expect.stringContaining("input[type=file]"), [
      "/tmp/episode.mp4",
    ]);
    expect(outcome.status).toBe("ready_to_publish");
  });

  it("formats Beijing schedule timestamps deterministically", () => {
    const bj = toBeijingTime(Date.parse("2026-11-05T10:00:00.000Z"));
    expect(bj.text).toBe("2026-11-05 18:00");
    expect(bj.ymd).toBe("2026-11-05");
    expect(bj.hm).toBe("18:00");
  });
});
