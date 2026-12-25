import { describe, expect, it, vi } from "vitest";

import { getPlatformAdapterV2 } from "../../../../../browser-extensions/knovum-publish/src/adapters/registry";
import type { BrowserDriver } from "../../../../../browser-extensions/knovum-publish/src/drivers/driver-contract";
import type { AdapterJob } from "../../../../../browser-extensions/knovum-publish/src/engine/adapter-contract";
import { runPublishAdapterV2 } from "../../../../../browser-extensions/knovum-publish/src/engine/runner";

function makeEvaluate(fn: (tabId: string, expr: string) => Promise<unknown>): BrowserDriver["evaluate"] {
  return vi.fn<(tabId: string, expr: string) => Promise<unknown>>(fn) as unknown as BrowserDriver["evaluate"];
}

function makeMockDriver(evaluate: BrowserDriver["evaluate"]): BrowserDriver {
  return {
    createTab: vi.fn<BrowserDriver["createTab"]>(async () => "tab-1"),
    getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
      id: "tab-1",
      url: "https://juejin.cn/editor/drafts/new?v=2",
      title: "Juejin",
    })),
    navigate: vi.fn<BrowserDriver["navigate"]>(async () => undefined),
    activateTab: vi.fn<BrowserDriver["activateTab"]>(async () => undefined),
    withFocus: (async (_tabId, fn) => fn()) as BrowserDriver["withFocus"],
    closeTab: vi.fn<BrowserDriver["closeTab"]>(async () => undefined),
    evaluate,
    waitFor: vi.fn<() => Promise<unknown>>(async () => true) as unknown as BrowserDriver["waitFor"],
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
  };
}

describe("Markdown inline CDN image upload (Juejin / CSDN)", () => {
  it("uploads local asset:// Markdown images via editor paste and rewrites them to CDN URLs", async () => {
    let cmValue = "";
    const writtenMarkdowns: string[] = [];
    const job: AdapterJob = {
      recordId: "pub-juejin-img",
      platformId: "juejin",
      payload: {
        title: "月亮的小船",
        bodyMarkdown:
          "## 第一节\n\n![月亮的小船](asset://localhost/%2FUsers%2Fzand%2Fassets%2Feditor-cd7f3ae1.png)\n\n正文。",
        bodyHtml: "",
        plainText: "正文。",
        threadItems: [],
        tags: [],
        assetIds: ["img-1"],
      },
      assets: [
        {
          assetId: "img-1",
          fileName: "editor-cd7f3ae1.png",
          mimeType: "image/png",
          localPath: "/Users/zand/assets/editor-cd7f3ae1.png",
          byteSize: 2048,
        },
      ],
    };

    const driver = makeMockDriver(
      makeEvaluate(async (_tabId, expr) => {
        if (expr.includes(".auth-modal-box")) return false;
        if (expr.includes("?.value ??")) return "月亮的小船";
        if (expr.includes("visible.includes")) return { ok: true, chars: 90 };
        if (expr.includes('new ClipboardEvent("paste"')) {
          cmValue = "![editor-cd7f3ae1.png](https://p3-xtjj-sign.byteimg.com/tos-cn-i-73owjymdk6/demo.png)";
          return true;
        }
        if (expr.includes('cm5.getValue() || ""')) return cmValue;
        if (expr.includes("cm5.setValue(")) {
          writtenMarkdowns.push(expr);
          return "cm5";
        }
        return true;
      }),
    );

    const outcome = await runPublishAdapterV2({
      driver,
      adapter: getPlatformAdapterV2("juejin")!,
      job,
      readAssetBase64: async () => "ZmFrZS1wbmc=",
      report: () => undefined,
      readyTimeoutMs: 2_000,
    });

    expect(outcome.status).toBe("ready_to_publish");
    expect(outcome.diagnostics?.some((d) => d.field === "images" && d.status === "verified")).toBe(true);
    const finalSetValue = writtenMarkdowns.at(-1) ?? "";
    expect(finalSetValue).toContain("https://p3-xtjj-sign.byteimg.com/tos-cn-i-73owjymdk6/demo.png");
    expect(finalSetValue).not.toContain("asset://localhost");
  });
});
