import { describe, expect, it, vi } from "vitest";

import { getPlatformAdapter } from "../adapters/registry";
import {
  type AdapterAsset,
  type AdapterJob,
  type AdapterPlatformId,
  type FieldDiagnostic,
  fieldMissing,
  fieldOk,
  type PlatformAdapter,
} from "../composer/adapter-contract";
import { runPublishAdapter } from "../composer/runner";
import type { BrowserDriver } from "../drivers/driver-contract";
import { createMockDriver, mockEvaluate } from "./mock-driver";

function makeJob(platformId: AdapterPlatformId, assets: readonly AdapterAsset[] = []): AdapterJob {
  return {
    recordId: `runner-${platformId}`,
    platformId,
    payload: {
      title: "Runner Test",
      bodyMarkdown: "Body text",
      bodyHtml: "<p>Body text</p>",
      plainText: "Formatted plain body text.",
      threadItems: [],
      tags: ["knovum"],
      coverAssetId: null,
      scheduledAt: null,
      postMode: null,
      assetIds: assets.map((a) => a.assetId),
    },
    assets,
  };
}

describe("CR-022: non-idempotent afterUpload, failureCategory & Instagram Polaris video gate", () => {
  it("does not blindly catch-retry afterUpload and honors needsFocusForAfterUpload", async () => {
    const afterUpload = vi.fn<() => Promise<FieldDiagnostic[]>>(async () => {
      throw new Error("non-idempotent failure");
    });
    const withFocus = vi.fn<(_tabId: string, fn: () => Promise<unknown>) => Promise<unknown>>(
      async (_tabId, fn) => fn(),
    );
    const adapter: PlatformAdapter = {
      id: "douyin",
      displayName: "Synthetic",
      composeUrl: () => "https://example.com/compose",
      loginCheck: { urlPatterns: [] },
      readyExpr: () => "true",
      fillFields: async () => [fieldOk("title", "ok")],
      uploadDoneExpr: "true",
      needsFocusForAfterUpload: true,
      afterUpload,
      publishButtonExpr: "null",
    };

    const driver = createMockDriver({ withFocus: withFocus as unknown as BrowserDriver["withFocus"] });
    const outcome = await runPublishAdapter({
      driver,
      adapter,
      job: makeJob("douyin"),
      readAssetBase64: async () => null,
      report: () => undefined,
    });

    expect(withFocus).toHaveBeenCalledTimes(1);
    expect(afterUpload).toHaveBeenCalledTimes(1);
    expect(outcome.status).toBe("failed");
  });

  it("classifies all-missing diagnostics as selector_changed", async () => {
    const adapter: PlatformAdapter = {
      id: "csdn",
      displayName: "Synthetic",
      composeUrl: () => "https://example.com/compose",
      loginCheck: { urlPatterns: [] },
      readyExpr: () => "true",
      fillFields: async () => [fieldOk("title", "ok"), fieldMissing("digest", "missing")],
      publishButtonExpr: "null",
    };
    const outcome = await runPublishAdapter({
      driver: createMockDriver(),
      adapter,
      job: makeJob("csdn"),
      readAssetBase64: async () => null,
      report: () => undefined,
    });
    expect(outcome.failureCategory).toBe("selector_changed");
  });

  it("runs Instagram Polaris upload patch only for video jobs, not image-only posts", async () => {
    const evaluatedExprs: string[] = [];
    const driver = createMockDriver({
      evaluate: mockEvaluate(async (_tabId, expr) => {
        evaluatedExprs.push(expr);
        if (expr.includes("e.innerText")) return "Formatted plain body text.\n\n#knovum";
        return true;
      }),
    });

    const adapter = getPlatformAdapter("instagram")!;
    const imageAsset: AdapterAsset = {
      assetId: "img-1",
      fileName: "photo.png",
      mimeType: "image/png",
      localPath: "/tmp/photo.png",
      byteSize: 4096,
    };
    await adapter.fillFields({
      driver,
      tabId: "tab-1",
      job: makeJob("instagram", [imageAsset]),
      readAssetBase64: async () => null,
      report: () => undefined,
    });
    expect(evaluatedExprs.some((expr) => expr.includes("PolarisInstajax"))).toBe(false);

    evaluatedExprs.length = 0;
    const videoAsset: AdapterAsset = {
      assetId: "vid-1",
      fileName: "reel.mp4",
      mimeType: "video/mp4",
      localPath: "/tmp/reel.mp4",
      byteSize: 8192,
    };
    await adapter.fillFields({
      driver,
      tabId: "tab-1",
      job: makeJob("instagram", [videoAsset]),
      readAssetBase64: async () => null,
      report: () => undefined,
    });
    expect(evaluatedExprs.some((expr) => expr.includes("PolarisInstajax"))).toBe(true);
  });
});
