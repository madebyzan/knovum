#!/usr/bin/env node
/**
 * Live-page preflight doctor: checks login state & real DOM `readyExpr` across platforms
 * on a real Chrome CDP port (default 9333). Distinguishes `not_logged_in` vs `selector_changed`.
 *
 * Usage:
 *   node scripts/publish-dev/doctor.mjs [--only xiaohongshu,wechat_official] [--port 9333]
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
const { ALL_PLATFORM_ADAPTERS, createNodeCdpDriver, probeAdapterPreflight } = await import(
  pathToFileURL(runnerPath).href
);

const args = process.argv.slice(2);
const flag = (name) => {
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : null;
};
const only =
  flag("--only")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean) ?? null;
const port = Number(flag("--port") || process.env.KNOVUM_CDP_PORT || 9333);

const targets = ALL_PLATFORM_ADAPTERS.filter((a) => !only || only.includes(a.id));
const driver = createNodeCdpDriver({ port });

async function checkAdapter(adapter) {
  const sampleJob = {
    recordId: `doctor-${adapter.id}`,
    platformId: adapter.id,
    payload: {
      title: "",
      bodyMarkdown: "",
      bodyHtml: "",
      plainText: "",
      threadItems: [],
      tags: [],
      assetIds: [],
    },
    assets: [],
  };
  let tabId = null;
  try {
    tabId = await driver.createTab(adapter.composeUrl(sampleJob), { active: false });
    const ctx = {
      driver,
      tabId,
      job: sampleJob,
      readAssetBase64: async () => null,
      report: () => undefined,
    };
    const res = await probeAdapterPreflight(ctx, adapter, 25_000);
    const badge =
      res.state === "ready" || res.state === "redirect"
        ? "✅ READY"
        : res.state === "not_logged_in"
          ? "🔑 LOGIN"
          : "💥 CHANGED";
    const detail = res.redirectUrl || (res.reason ? `${res.reason} (${res.url})` : res.url);
    console.log(`${badge.padEnd(11)} ${adapter.id.padEnd(18)} ${detail}`);
  } catch (err) {
    console.log(`❌ ERROR    ${adapter.id.padEnd(18)} ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    if (tabId) await driver.closeTab(tabId).catch(() => undefined);
  }
}

console.log(`Knovum Publish Doctor (CDP port ${port}) — checking ${targets.length} platform(s)…\n`);
await targets.reduce((chain, adapter) => chain.then(() => checkAdapter(adapter)), Promise.resolve());
driver.close();
