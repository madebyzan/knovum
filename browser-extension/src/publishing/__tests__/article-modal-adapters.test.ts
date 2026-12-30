import { describe, expect, it, vi } from "vitest";

import { getPlatformAdapter } from "../adapters/registry";
import type { AdapterAsset, AdapterJob, AdapterPlatformId } from "../composer/adapter-contract";
import { runPublishAdapter } from "../composer/runner";
import type { BrowserDriver } from "../drivers/driver-contract";
import { createMockDriver, mockEvaluate } from "./mock-driver";

function makeArticleJob(
  platformId: AdapterPlatformId,
  assets: readonly AdapterAsset[],
  coverAssetId: string | null = null,
): AdapterJob {
  return {
    recordId: `pub-${platformId}`,
    platformId,
    payload: {
      title: "Knovum Knowledge Post",
      subtitle: null,
      digest: "Concise digest",
      bodyMarkdown: "## Heading\n\nFormatted markdown body.",
      bodyHtml: "<section><h2>Heading</h2><p>Formatted HTML body.</p></section>",
      plainText: "Formatted plain body.",
      threadItems: [],
      tags: ["knovum", "knowledge"],
      themeId: "knovum-editorial",
      coverAssetId,
      subreddit: null,
      scheduledAt: null,
      postMode: null,
      assetIds: assets.map((a) => a.assetId),
    },
    assets,
  };
}

describe("Article publish modal & topic adapters (Juejin / CSDN / Zhihu)", () => {
  it("opens Juejin publish popover to fill cover, digest, and taxonomy tags", async () => {
    const job = makeArticleJob("juejin", [
      {
        assetId: "cover-1",
        fileName: "cover.png",
        mimeType: "image/png",
        localPath: "/tmp/cover.png",
        byteSize: 24_000,
      },
    ]);
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://juejin.cn/editor/drafts/new?v=2",
        title: "Juejin",
      })),
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes(".auth-modal-box")) return false;
        if (expr.includes("?.value ??")) {
          return expr.includes("textarea") ? "Concise digest" : "Knovum Knowledge Post";
        }
        if (expr.includes("setValue")) return "cm5";
        if (expr.includes("getValue")) return { ok: true, chars: 42 };
        return true;
      }),
    });

    const outcome = await runPublishAdapter({
      driver,
      adapter: getPlatformAdapter("juejin")!,
      job,
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(driver.click).toHaveBeenCalledWith("tab-1", expect.stringContaining("button.xitu-btn"));
    expect(driver.setFiles).toHaveBeenCalledWith("tab-1", expect.stringContaining(".publish-popup .panel"), [
      "/tmp/cover.png",
    ]);
    const fields = new Map((outcome.diagnostics ?? []).map((d) => [d.field, d.status]));
    expect(fields.get("title")).toBe("verified");
    expect(fields.get("body")).toBe("verified");
    expect(fields.get("cover")).toBe("verified");
    expect(fields.get("digest")).toBe("verified");
    expect(fields.get("tags")).toBe("verified");
    expect(outcome.status).toBe("ready_to_publish");
  });

  it("opens CSDN publish modal to fill tags, explicit coverAssetId, and digest", async () => {
    const job = makeArticleJob(
      "csdn",
      [
        {
          assetId: "img-1",
          fileName: "first.png",
          mimeType: "image/png",
          localPath: "/tmp/first.png",
          byteSize: 12_000,
        },
        {
          assetId: "img-2",
          fileName: "chosen-cover.png",
          mimeType: "image/png",
          localPath: "/tmp/chosen-cover.png",
          byteSize: 24_000,
        },
      ],
      "img-2",
    );

    const csdnTagChips: string[] = [];
    let pendingTag = "";
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://editor.csdn.net/md/",
        title: "CSDN",
      })),
      insertText: vi.fn<BrowserDriver["insertText"]>(async (_tabId, text) => {
        pendingTag = text;
      }),
      pressKey: vi.fn<BrowserDriver["pressKey"]>(async (_tabId, key) => {
        if (key === "Enter" && pendingTag) {
          csdnTagChips.push(pendingTag);
          pendingTag = "";
        }
      }),
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes(".login-box")) return false;
        if (expr.includes("mark_selection_title_el_tag")) return [...csdnTagChips];
        if (expr.includes("?.value ??")) {
          return expr.includes("textarea") ? "Concise digest" : "Knovum Knowledge Post";
        }
        if (expr.includes("setValue")) return "cm5";
        if (expr.includes("getValue")) return { ok: true, chars: 42 };
        return true;
      }),
    });

    const outcome = await runPublishAdapter({
      driver,
      adapter: getPlatformAdapter("csdn")!,
      job,
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(driver.setFiles).toHaveBeenCalledWith("tab-1", expect.stringContaining(".modal__inner-2"), [
      "/tmp/chosen-cover.png",
    ]);
    expect(driver.pressKey).not.toHaveBeenCalledWith("tab-1", "Escape");
    const fields = new Map((outcome.diagnostics ?? []).map((d) => [d.field, d.status]));
    expect(fields.get("title")).toBe("verified");
    expect(fields.get("body")).toBe("verified");
    expect(fields.get("tags")).toBe("verified");
    expect(fields.get("cover")).toBe("verified");
    expect(fields.get("digest")).toBe("verified");
    expect(outcome.status).toBe("ready_to_publish");
  });

  it("fills Zhihu title, body, explicit cover, and matching topics without falling back to unrelated options", async () => {
    const job = makeArticleJob("zhihu", [
      {
        assetId: "cover-zh",
        fileName: "zh-cover.png",
        mimeType: "image/png",
        localPath: "/tmp/zh-cover.png",
        byteSize: 16_000,
      },
    ]);
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://zhuanlan.zhihu.com/write",
        title: "Zhihu",
      })),
      writeHostClipboard: vi.fn<BrowserDriver["writeHostClipboard"]>(async () => true),
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes(".SignFlow")) return false;
        if (expr.includes("?.value ??")) return "Knovum Knowledge Post";
        if (expr.includes("badAsset")) {
          return { text: "Formatted HTML body. Formatted plain body.", blocks: 2, badAsset: false };
        }
        return true;
      }),
    });

    const outcome = await runPublishAdapter({
      driver,
      adapter: getPlatformAdapter("zhihu")!,
      job,
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(driver.setFiles).toHaveBeenCalledWith("tab-1", expect.stringContaining("WriteCoverV2"), [
      "/tmp/zh-cover.png",
    ]);
    const fields = new Map((outcome.diagnostics ?? []).map((d) => [d.field, d.status]));
    expect(fields.get("title")).toBe("verified");
    expect(fields.get("cover")).toBe("verified");
    expect(fields.get("tags")).toBe("verified");
    expect(outcome.status).toBe("ready_to_publish");
  });
});
