import { describe, expect, it, vi } from "vitest";

import { getPlatformAdapter } from "../adapters/registry";
import type { AdapterAsset, AdapterJob, AdapterPlatformId } from "../composer/adapter-contract";
import { runPublishAdapter } from "../composer/runner";
import type { BrowserDriver } from "../drivers/driver-contract";
import { createMockDriver, mockEvaluate } from "./mock-driver";

function makeJob(
  platformId: AdapterPlatformId,
  overrides: Partial<AdapterJob["payload"]> = {},
  assets: readonly AdapterAsset[] = [],
): AdapterJob {
  return {
    recordId: `diag-${platformId}`,
    platformId,
    payload: {
      title: "Diagnostic Post",
      bodyMarkdown: "Body text",
      bodyHtml: "<p>Body text</p>",
      plainText: "Formatted plain body text.",
      threadItems: [],
      tags: ["knovum"],
      coverAssetId: null,
      scheduledAt: null,
      postMode: null,
      assetIds: assets.map((a) => a.assetId),
      ...overrides,
    },
    assets,
  };
}

const SAMPLE_IMAGE: AdapterAsset = {
  assetId: "img-1",
  fileName: "cover.png",
  mimeType: "image/png",
  localPath: "/tmp/cover.png",
  byteSize: 4096,
};

describe("CR-026: adapters emit fieldMissing/fieldMismatch instead of silently dropping", () => {
  it("emits fieldMissing and upload_failed on LinkedIn when media input is missing", async () => {
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://www.linkedin.com/feed/?shareActive=true",
        title: "LinkedIn",
      })),
      waitFor: vi.fn<() => Promise<unknown>>(async () => null) as unknown as BrowserDriver["waitFor"],
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes("form.login__form")) return false;
        if (expr.includes('input[type="file"]')) return false;
        if (expr.includes("e.innerText")) return "Formatted plain body text.\n\n#knovum";
        return true;
      }),
    });

    const outcome = await runPublishAdapter({
      driver,
      adapter: getPlatformAdapter("linkedin")!,
      job: makeJob("linkedin", {}, [SAMPLE_IMAGE]),
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(outcome.status).toBe("partial_filled");
    expect(outcome.failureCategory).toBe("upload_failed");
    expect(outcome.diagnostics?.some((d) => d.field === "images" && d.status === "missing")).toBe(true);
  });

  it("emits fieldMissing on Reddit when media file input is missing", async () => {
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://www.reddit.com/submit",
        title: "Reddit",
      })),
      waitFor: vi.fn<() => Promise<unknown>>(async () => null) as unknown as BrowserDriver["waitFor"],
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes("shreddit-login")) return false;
        if (expr.includes("?.value ??")) return "Diagnostic Post";
        if (expr.includes("badAsset"))
          return { text: "Formatted plain body text.", blocks: 1, badAsset: false };
        if (expr.includes('input[type="file"]')) return false;
        return true;
      }),
    });

    const outcome = await runPublishAdapter({
      driver,
      adapter: getPlatformAdapter("reddit")!,
      job: makeJob("reddit", {}, [SAMPLE_IMAGE]),
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(outcome.status).toBe("partial_filled");
    expect(outcome.diagnostics?.some((d) => d.field === "images" && d.status === "missing")).toBe(true);
  });

  it("emits fieldMismatch for scheduledAt on multi-tweet X threads and ignores assets without localPath", async () => {
    const badVideo: AdapterAsset = {
      assetId: "vid-missing",
      fileName: "missing.mp4",
      mimeType: "video/mp4",
      localPath: "",
      byteSize: 999,
    };
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://x.com/compose/post",
        title: "X",
      })),
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes("LoginForm_Login_Button")) return false;
        if (expr.includes("tweetTextarea_0") && expr.includes("e.innerText")) return "Tweet 1\n\n#knovum";
        if (expr.includes("tweetTextarea_1") && expr.includes("e.innerText")) return "Tweet 2";
        return true;
      }),
    });

    const job = makeJob(
      "x",
      {
        scheduledAt: Date.now() + 3_600_000,
        threadItems: [
          { id: "t1", text: "Tweet 1", assetIds: ["vid-missing", "img-1"] },
          { id: "t2", text: "Tweet 2", assetIds: [] },
        ],
      },
      [badVideo, SAMPLE_IMAGE],
    );

    const outcome = await runPublishAdapter({
      driver,
      adapter: getPlatformAdapter("x")!,
      job,
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(driver.setFiles).toHaveBeenCalledWith("tab-1", expect.any(String), ["/tmp/cover.png"]);
    expect(outcome.diagnostics?.some((d) => d.field === "schedule" && d.status === "mismatch")).toBe(true);
    expect(outcome.status).toBe("partial_filled");
    expect(outcome.failureCategory).toBe("editor_rejected");
  });

  it("emits fieldMissing on Zhihu when cover upload input is absent", async () => {
    const driver = createMockDriver({
      getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
        id: "tab-1",
        url: "https://zhuanlan.zhihu.com/write",
        title: "Zhihu",
      })),
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes(".SignFlow")) return false;
        if (expr.includes("?.value ??")) return "Diagnostic Post";
        if (expr.includes("badAsset"))
          return { text: "Formatted plain body text.", blocks: 1, badAsset: false };
        if (expr.includes("WriteCoverV2")) return false;
        return true;
      }),
    });

    const outcome = await runPublishAdapter({
      driver,
      adapter: getPlatformAdapter("zhihu")!,
      job: makeJob("zhihu", { tags: [] }, [SAMPLE_IMAGE]),
      readAssetBase64: async () => null,
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(outcome.diagnostics?.some((d) => d.field === "cover" && d.status === "missing")).toBe(true);
    expect(outcome.failureCategory).toBe("selector_changed");
  });
});
