import fs from "node:fs";
import readline from "node:readline";

import { ALL_PLATFORM_ADAPTERS, getPlatformAdapterV2 } from "./adapters/registry";
import { createNodeCdpDriver } from "./drivers/node-cdp-driver";
import type { AdapterAsset, AdapterJob, JobProgressReport } from "./engine/adapter-contract";
import { probeAdapterPreflight, runPublishAdapterV2 } from "./engine/runner";
import { runMetricsSyncV2 } from "./metrics/runner";
import type { MetricsSyncReport, QueuedMetricsSyncJob } from "./metrics/types";

export {
  ALL_PLATFORM_ADAPTERS,
  createNodeCdpDriver,
  getPlatformAdapterV2,
  probeAdapterPreflight,
  runMetricsSyncV2,
  runPublishAdapterV2,
};

function emitLine(payload: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function createStdioClipboardBridge() {
  let seq = 0;
  const pending = new Map<string, (ok: boolean) => void>();
  const rl = readline.createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    try {
      const msg = JSON.parse(line) as { id?: string; ok?: boolean };
      if (msg.id && pending.has(msg.id)) {
        const resolve = pending.get(msg.id)!;
        pending.delete(msg.id);
        resolve(Boolean(msg.ok));
      }
    } catch {
      // Ignore malformed lines.
    }
  });

  function sendAndWait(payload: Record<string, unknown>): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const id = `cb-${++seq}`;
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve(false);
      }, 4_000);
      if (typeof timer.unref === "function") timer.unref();
      pending.set(id, (ok) => {
        clearTimeout(timer);
        resolve(ok);
      });
      emitLine({ ...payload, id });
    });
  }

  return {
    writeHostClipboard: (html: string | null, plainText: string) =>
      sendAndWait({ type: "clipboard_write", html, plain_text: plainText }),
    restoreHostClipboard: async () => {
      await sendAndWait({ type: "clipboard_restore" });
    },
    close: () => rl.close(),
  };
}

function emitReport(report: JobProgressReport): void {
  emitLine({
    type: "report",
    report: {
      status: report.status,
      failureCategory: report.failureCategory ?? null,
      diagnostics: report.diagnostics ?? [],
      screenshotBase64: report.screenshotBase64 ?? null,
      stepMessage: report.stepMessage ?? null,
      externalUrl: report.externalUrl ?? null,
      errorMessage: report.errorMessage ?? null,
    },
  });
}

function emitMetricsReport(report: MetricsSyncReport): void {
  emitLine({
    type: "metrics_report",
    report,
  });
}

async function readLocalAssetBase64(asset: AdapterAsset): Promise<string | null> {
  try {
    return fs.readFileSync(asset.localPath).toString("base64");
  } catch {
    return null;
  }
}

async function runCli(): Promise<void> {
  const jobFile = process.argv[2];
  if (!jobFile || !fs.existsSync(jobFile)) return;
  const parsed = JSON.parse(fs.readFileSync(jobFile, "utf8")) as
    | (AdapterJob & { kind?: string })
    | QueuedMetricsSyncJob;

  if (parsed.kind === "metrics_sync") {
    const driver = createNodeCdpDriver();
    try {
      await runMetricsSyncV2({
        driver,
        job: parsed as QueuedMetricsSyncJob,
        report: emitMetricsReport,
      });
    } finally {
      driver.close();
    }
    return;
  }

  const job = parsed as AdapterJob;
  const adapter = getPlatformAdapterV2(job.platformId);
  if (!adapter) {
    emitReport({
      status: "failed",
      failureCategory: "unknown",
      errorMessage: `No adapter registered for platform ${job.platformId}`,
    });
    process.exit(1);
  }

  const clipboard = createStdioClipboardBridge();
  const driver = createNodeCdpDriver({
    writeHostClipboard: clipboard.writeHostClipboard,
    restoreHostClipboard: clipboard.restoreHostClipboard,
  });
  try {
    await runPublishAdapterV2({
      driver,
      adapter,
      job,
      readAssetBase64: readLocalAssetBase64,
      report: emitReport,
    });
  } finally {
    clipboard.close();
    driver.close();
  }
}

if (process.argv[2] && process.argv[2].endsWith(".json")) {
  void runCli()
    .then(() => process.exit(0))
    .catch((err) => {
      emitReport({
        status: "failed",
        failureCategory: "unknown",
        errorMessage: err instanceof Error ? err.message : String(err),
      });
      process.exit(1);
    });
}
