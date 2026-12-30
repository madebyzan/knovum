import { describe, expect, it } from "vitest";

import type { StoredGatewayConfig } from "../../gateway/client";
import { fillXArticle, plainTextToArticleHtml } from "../adapters/platforms/x-article";
import type { AdapterJob, AdapterRunContext } from "../composer/adapter-contract";
import { resolveInlineImagesToCdn, sanitizeCdnUrlForHtmlAttr } from "../composer/image-cdn-upload";
import { createBridgeJobDispatcher, respondAsync } from "../job-dispatcher";
import { createMockDriver, mockEvaluate } from "./mock-driver";

function makeBaseJob(overrides: Partial<AdapterJob> = {}): AdapterJob {
  return {
    recordId: "rec-1",
    platformId: "x",
    payload: {
      title: "Security Test",
      bodyMarkdown: "",
      bodyHtml: "",
      plainText: "Hello <img src=x onerror=alert(1)> & Vec<T>\nLine 2\n\nSecond \"quoted\" 'para'",
      threadItems: [],
      tags: [],
      assetIds: [],
      postMode: "article",
    },
    assets: [],
    ...overrides,
  };
}

describe("CR-029: X Article XSS escaping & CDN URL injection defense", () => {
  it("escapes HTML entities and preserves paragraphs/line breaks in plainTextToArticleHtml", () => {
    const html = plainTextToArticleHtml("Vec<T> & <img onerror=alert(1)>\nline2\n\n\"hi\" 'there'");
    expect(html).toBe(
      "<p>Vec&lt;T&gt; &amp; &lt;img onerror=alert(1)&gt;<br>line2</p><p>&quot;hi&quot; &#39;there&#39;</p>",
    );
  });

  it("passes escaped HTML to X Article pasteHTML when bodyHtml is empty", async () => {
    let pastedExpr = "";
    let pasted = false;
    const driver = createMockDriver({
      evaluate: mockEvaluate(async (_tabId, expr) => {
        if (expr.includes(')("pasteHTML",')) {
          pastedExpr = expr;
          pasted = true;
          return { ok: true };
        }
        if (expr.includes(')("state",')) {
          return {
            composer: true,
            draftOk: true,
            blocks: pasted ? 2 : 1,
            imgs: 0,
            textBlocks: 2,
            title: "Security Test",
          };
        }
        return { ok: true };
      }),
    });

    const ctx: AdapterRunContext = {
      driver,
      tabId: "tab-1",
      job: makeBaseJob(),
      readAssetBase64: async () => null,
      report: () => undefined,
    };
    const diags = await fillXArticle(ctx);
    expect(diags.some((d) => d.field === "body" && d.status === "verified")).toBe(true);
    expect(pastedExpr).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(pastedExpr).toContain("Vec&lt;T&gt;");
    expect(pastedExpr).not.toContain("<img src=x");
  });

  it("validates http/https scheme, escapes attributes, handles single quotes and avoids $& corruption", async () => {
    expect(sanitizeCdnUrlForHtmlAttr("javascript:alert(1)")).toBeNull();
    expect(sanitizeCdnUrlForHtmlAttr("file:///etc/passwd")).toBeNull();
    expect(sanitizeCdnUrlForHtmlAttr("https://cdn.example.com/a.png?k=$&x=1")).toBe(
      "https://cdn.example.com/a.png?k=$&amp;x=1",
    );

    const job = makeBaseJob({
      platformId: "zhihu",
      payload: {
        title: "CDN Test",
        bodyMarkdown: "",
        bodyHtml:
          "<p><img data-knovum-asset-id='img-1' src='asset://localhost/%2Ftmp%2Fa.png'><img data-knovum-asset-id=\"img-2\" src=\"asset://localhost/%2Ftmp%2Fb.png\"></p>",
        plainText: "body",
        threadItems: [],
        tags: [],
        assetIds: ["img-1", "img-2"],
      },
      assets: [
        {
          assetId: "img-1",
          fileName: "a.png",
          mimeType: "image/png",
          localPath: "/tmp/a.png",
          byteSize: 100,
        },
        {
          assetId: "img-2",
          fileName: "b.png",
          mimeType: "image/png",
          localPath: "/tmp/b.png",
          byteSize: 100,
        },
      ],
    });

    let uploadCall = 0;
    const driver = createMockDriver({
      evaluate: mockEvaluate(async () => {
        uploadCall += 1;
        return uploadCall === 1 ? 'https://cdn.example.com/pic.png?q=$&a=1&b=">' : "javascript:alert(1)";
      }),
    });

    const outcome = await resolveInlineImagesToCdn(
      { driver, tabId: "tab-1", job, readAssetBase64: async () => "ZmFrZQ==", report: () => undefined },
      "zhihu",
      job.payload.bodyHtml,
    );

    expect(outcome.uploaded).toBe(1);
    expect(outcome.unresolved).toBe(1);
    expect(outcome.html).toContain('src="https://cdn.example.com/pic.png?q=$&amp;a=1&amp;b=%22%3E"');
    expect(outcome.html).not.toContain('src="https://cdn.example.com/pic.png?q=src=');
    expect(outcome.html).not.toContain("javascript:alert");
  });
});

describe("CR-030: Concurrent publish FIFO queue, deduplication & respondAsync", () => {
  const config: StoredGatewayConfig = { gatewayPort: 47821, token: "tok" };

  it("serializes concurrent publish jobs so clipboard steps never interleave and deduplicates in-flight IDs", async () => {
    const timeline: string[] = [];
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const dispatcher = createBridgeJobDispatcher({
      runPublish: async (_cfg, job) => {
        timeline.push(`start:${job.recordId}`);
        if (job.recordId === "job-a") await firstGate;
        timeline.push(`end:${job.recordId}`);
      },
      runMetrics: async (_cfg, mJob) => {
        timeline.push(`metrics:${mJob.syncId}`);
      },
    });

    const jobA = makeBaseJob({ recordId: "job-a" });
    const jobB = makeBaseJob({ recordId: "job-b" });

    expect(dispatcher.enqueuePublish(config, jobA)).toBe(true);
    expect(dispatcher.enqueuePublish(config, jobA)).toBe(false);
    expect(dispatcher.enqueuePublish(config, jobB)).toBe(true);

    const mJob = { kind: "metrics_sync" as const, syncId: "sync-1", targets: [], createdAt: Date.now() };
    expect(dispatcher.enqueueMetrics(config, mJob)).toBe(true);
    expect(dispatcher.enqueueMetrics(config, mJob)).toBe(false);

    releaseFirst?.();
    await dispatcher.whenIdle();

    expect(timeline.filter((e) => e.includes("job-"))).toEqual([
      "start:job-a",
      "end:job-a",
      "start:job-b",
      "end:job-b",
    ]);
  });

  it("responds with structured error when respondAsync promise rejects", async () => {
    const replyPromise = new Promise<unknown>((resolve) => {
      const keepOpen = respondAsync(Promise.reject(new Error("bridge failure")), resolve);
      expect(keepOpen).toBe(true);
    });
    expect(await replyPromise).toEqual({ ok: false, error: "bridge failure" });
  });
});
