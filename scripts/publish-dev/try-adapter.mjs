#!/usr/bin/env node
/**
 * Live-page adapter runner: executes ONE real Knovum PlatformAdapter against a real logged-in
 * Chrome CDP tab, prints per-field read-back diagnostics, and saves a JPEG screenshot to `.tmp/publish-shots/`.
 *
 * Usage:
 *   node scripts/publish-dev/try-adapter.mjs <platformId> <fixture.json> [--port 9333]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildBrowserExtension } from "../build-browser-extension.mjs";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const runnerPath = path.join(repoRoot, "src-tauri", "resources", "publish-cdp-runner.mjs");
if (!fs.existsSync(runnerPath)) {
  await buildBrowserExtension();
}
const { createNodeCdpDriver, getPlatformAdapter, runPublishAdapter } = await import(
  pathToFileURL(runnerPath).href
);

const args = process.argv.slice(2);
const [platformId, fixturePath] = args;
if (!platformId || !fixturePath) {
  console.error("Usage: node scripts/publish-dev/try-adapter.mjs <platformId> <fixture.json> [--port 9333]");
  process.exit(2);
}
const portIdx = args.indexOf("--port");
const port = Number((portIdx >= 0 ? args[portIdx + 1] : null) || process.env.KNOVUM_CDP_PORT || 9333);

const adapter = getPlatformAdapter(platformId);
if (!adapter) {
  console.error(`Unknown platformId: ${platformId}`);
  process.exit(2);
}

const job = JSON.parse(fs.readFileSync(path.resolve(fixturePath), "utf8"));
job.platformId = platformId;
job.recordId ||= `try-${platformId}-${Date.now()}`;

const driver = createNodeCdpDriver({ port });
try {
  const outcome = await runPublishAdapter({
    driver,
    adapter,
    job,
    readAssetBase64: async (asset) => {
      try {
        return fs.readFileSync(asset.localPath).toString("base64");
      } catch {
        return null;
      }
    },
    report: (r) => {
      console.log(`[${r.status}] ${r.stepMessage || r.errorMessage || ""}`);
    },
  });
  console.log("\nDiagnostics:");
  for (const d of outcome.diagnostics ?? []) {
    const icon = d.status === "verified" ? "✓" : d.status === "skipped" ? "·" : "✗";
    console.log(`  ${icon} ${d.field}: ${d.actualSummary || d.message || d.status}`);
  }
  if (outcome.screenshotBase64) {
    const shotDir = path.join(repoRoot, ".tmp", "publish-shots");
    fs.mkdirSync(shotDir, { recursive: true });
    const out = path.join(shotDir, `${platformId}-${Date.now()}.jpg`);
    fs.writeFileSync(out, Buffer.from(outcome.screenshotBase64, "base64"));
    console.log(`\nSaved verification screenshot: ${out}`);
  }
} finally {
  driver.close();
}
