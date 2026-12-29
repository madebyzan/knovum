import { loadGatewayConfig } from "../../gateway/client";
import { sleep } from "../drivers/driver-contract";
import { createExtensionCdpDriver } from "../drivers/extension-cdp-driver";
import type { AdapterJob, AdapterPlatformId } from "../engine/adapter-contract";
import { reportPublishJob } from "../gateway-api";
import { getMetricsCollector } from "../metrics/collectors";
import { matchTargetsToPosts } from "../metrics/matching";
import type { MetricsSyncTarget } from "../metrics/types";
import {
  readWatchedTabs,
  recordRecentPublishEvent,
  removeWatchedRecord,
  removeWatchedTab,
  upsertWatchedTab,
  type WatchedPublishTab,
} from "./activity-store";
import { classifyPostPublishUrl, resolveTargetPublishStatus } from "./rules";

const LANDING_SETTLE_DELAY_MS = 1_500;
const LANDING_RETRY_DELAY_MS = 4_000;

const inFlightRecords = new Set<string>();
let installed = false;

export async function watchFilledPublishTab(
  tabId: number,
  job: AdapterJob,
  initialUrl: string,
): Promise<void> {
  const entry = await upsertWatchedTab(tabId, job, initialUrl);
  await recordRecentPublishEvent({
    recordId: entry.recordId,
    platformId: entry.platformId,
    title: entry.title,
    status: "ready_to_publish",
    externalUrl: null,
    updatedAt: entry.createdAt,
  });
}

async function tryCollectPublishedUrl(
  collector: NonNullable<ReturnType<typeof getMetricsCollector>>,
  driver: ReturnType<typeof createExtensionCdpDriver>,
  platformId: AdapterPlatformId,
  target: MetricsSyncTarget,
): Promise<string | null> {
  const collected = await collector.collect(driver, [target]).catch(() => null);
  if (!collected || collected.status !== "ok") return null;
  const matched = collected.items
    ? [...collected.items]
    : matchTargetsToPosts(platformId, [target], collected.posts ?? []);
  return matched[0]?.externalUrl?.trim() || null;
}

async function lookupPublishedUrl(entry: WatchedPublishTab): Promise<string | null> {
  const collector = getMetricsCollector(entry.platformId);
  if (!collector) return null;

  const target: MetricsSyncTarget = {
    recordId: entry.recordId,
    spaceId: "",
    platformId: entry.platformId,
    title: entry.title,
    externalUrl: null,
    status: "ready_to_publish",
    createdAt: entry.createdAt,
    scheduledAt: entry.scheduledAt,
  };
  const driver = createExtensionCdpDriver({
    writeHostClipboard: async () => false,
    restoreHostClipboard: async () => undefined,
  });

  await sleep(LANDING_SETTLE_DELAY_MS);
  const first = await tryCollectPublishedUrl(collector, driver, entry.platformId, target);
  if (first) return first;
  await sleep(LANDING_RETRY_DELAY_MS);
  return tryCollectPublishedUrl(collector, driver, entry.platformId, target);
}

async function resolveExternalUrl(
  signal: NonNullable<ReturnType<typeof classifyPostPublishUrl>>,
  status: "published" | "scheduled",
  entry: WatchedPublishTab,
): Promise<string | null> {
  if (signal.kind === "direct_post") return signal.externalUrl;
  if (status === "scheduled" || !entry.title.trim()) return null;
  return lookupPublishedUrl(entry);
}

async function handlePotentialPublish(tabId: number, url: string): Promise<void> {
  const entries = await readWatchedTabs();
  const entry = entries.find((item) => item.tabId === tabId);
  if (!entry || inFlightRecords.has(entry.recordId)) return;

  const signal = classifyPostPublishUrl(entry.platformId, url, entry.initialUrl);
  if (!signal) return;

  inFlightRecords.add(entry.recordId);
  try {
    const config = await loadGatewayConfig();
    if (!config) return;
    const nowMs = Date.now();
    const status = resolveTargetPublishStatus(signal, entry.scheduledAt, nowMs);
    const externalUrl = await resolveExternalUrl(signal, status, entry);
    const reported = await reportPublishJob(config, entry.recordId, {
      status,
      ...(externalUrl ? { externalUrl } : {}),
    });
    if (!reported) return;
    await removeWatchedRecord(entry.recordId);
    await recordRecentPublishEvent({
      recordId: entry.recordId,
      platformId: entry.platformId,
      title: entry.title,
      status,
      externalUrl: externalUrl ?? null,
      updatedAt: nowMs,
    });
  } finally {
    inFlightRecords.delete(entry.recordId);
  }
}

export function installPublishCompletionWatcher(): void {
  if (installed) return;
  installed = true;

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const candidateUrl = changeInfo.url ?? (changeInfo.status === "complete" ? tab.url : undefined);
    if (!candidateUrl) return;
    void handlePotentialPublish(tabId, candidateUrl);
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void removeWatchedTab(tabId);
  });
}
