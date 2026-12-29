import { loadGatewayConfig } from "../../gateway/client";
import { sleep } from "../drivers/driver-contract";
import { createExtensionCdpDriver } from "../drivers/extension-cdp-driver";
import type { AdapterJob, AdapterPlatformId } from "../engine/adapter-contract";
import { reportPublishJob } from "../gateway-api";
import { getMetricsCollector } from "../metrics/collectors";
import { hasScheduledXPost } from "../metrics/collectors-x";
import { matchTargetsToPosts } from "../metrics/matching";
import type { CollectedRecordMetrics, MetricsSyncTarget } from "../metrics/types";
import {
  readWatchedTabs,
  recordRecentPublishEvent,
  removeWatchedRecord,
  removeWatchedTab,
  upsertWatchedTab,
  type WatchedPublishTab,
} from "./activity-store";
import { verifyDirectPostTab } from "./page-verifier";
import { classifyPostPublishUrl, type PublishUrlSignal, resolveTargetPublishStatus } from "./rules";

const LANDING_SETTLE_DELAY_MS = 1_500;
const LANDING_RETRY_DELAY_MS = 4_000;
const DIRECT_VERIFY_RETRY_DELAY_MS = 2_500;
const REJECT_COOLDOWN_MS = 15_000;

interface RejectionMemo {
  readonly url: string;
  readonly untilMs: number;
  readonly fromComplete: boolean;
}

const inFlightRecords = new Set<string>();
const pendingUrlByRecord = new Map<string, { tabId: number; url: string; isComplete: boolean }>();
const rejectionByRecord = new Map<string, RejectionMemo>();
let installed = false;

export async function watchFilledPublishTab(
  tabId: number,
  job: AdapterJob,
  initialUrl: string,
): Promise<void> {
  rejectionByRecord.delete(job.recordId);
  pendingUrlByRecord.delete(job.recordId);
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

async function tryMatchPublishedPost(
  collector: NonNullable<ReturnType<typeof getMetricsCollector>>,
  driver: ReturnType<typeof createExtensionCdpDriver>,
  platformId: AdapterPlatformId,
  target: MetricsSyncTarget,
): Promise<CollectedRecordMetrics | null> {
  const collected = await collector.collect(driver, [target]).catch(() => null);
  if (!collected || collected.status !== "ok") return null;
  const matched = collected.items
    ? [...collected.items]
    : matchTargetsToPosts(platformId, [target], collected.posts ?? []);
  return matched[0] ?? null;
}

async function lookupPublishedInAccount(entry: WatchedPublishTab): Promise<CollectedRecordMetrics | null> {
  const matchText = (entry.matchText || entry.title).trim();
  const collector = getMetricsCollector(entry.platformId);
  if (!collector || !matchText) return null;

  const target: MetricsSyncTarget = {
    recordId: entry.recordId,
    spaceId: "",
    platformId: entry.platformId,
    title: matchText,
    externalUrl: null,
    status: "ready_to_publish",
    createdAt: entry.createdAt,
    scheduledAt: entry.scheduledAt,
  };
  const driver = createExtensionCdpDriver();

  await sleep(LANDING_SETTLE_DELAY_MS);
  const first = await tryMatchPublishedPost(collector, driver, entry.platformId, target);
  if (first) return first;
  await sleep(LANDING_RETRY_DELAY_MS);
  return tryMatchPublishedPost(collector, driver, entry.platformId, target);
}

async function verifyDirectPostWithRetry(
  tabId: number,
  entry: WatchedPublishTab,
  externalUrl: string,
): Promise<boolean> {
  const matchText = (entry.matchText || entry.title).trim();
  if (!matchText) return false;
  const params = {
    tabId,
    platformId: entry.platformId,
    url: externalUrl,
    matchText,
    createdAt: entry.createdAt,
  };
  await sleep(LANDING_SETTLE_DELAY_MS);
  if (await verifyDirectPostTab(params)) return true;
  await sleep(DIRECT_VERIFY_RETRY_DELAY_MS);
  return verifyDirectPostTab(params);
}

interface VerifiedPublishOutcome {
  readonly status: "published" | "scheduled";
  readonly externalUrl: string | null;
}

function normalizeMatchedUrl(matched: CollectedRecordMetrics | null): string | null {
  return matched?.externalUrl?.trim() || null;
}

async function verifyScheduledInAccount(entry: WatchedPublishTab): Promise<boolean> {
  const matchText = (entry.matchText || entry.title).trim();
  if (!matchText) return false;
  if (entry.platformId === "x") {
    await sleep(LANDING_SETTLE_DELAY_MS);
    return hasScheduledXPost(createExtensionCdpDriver(), matchText).catch(() => false);
  }
  return false;
}

async function verifySignal(
  tabId: number,
  signal: PublishUrlSignal,
  entry: WatchedPublishTab,
  nowMs: number,
): Promise<VerifiedPublishOutcome | null> {
  if (signal.kind === "direct_post") {
    const confirmed = await verifyDirectPostWithRetry(tabId, entry, signal.externalUrl);
    return confirmed ? { status: "published", externalUrl: signal.externalUrl } : null;
  }

  const status = resolveTargetPublishStatus(signal, entry.scheduledAt, nowMs);
  if (signal.kind === "dedicated_success") {
    const matched = status === "scheduled" ? null : await lookupPublishedInAccount(entry);
    return { status, externalUrl: normalizeMatchedUrl(matched) };
  }

  if (status === "scheduled") {
    const confirmed = await verifyScheduledInAccount(entry);
    return confirmed ? { status: "scheduled", externalUrl: null } : null;
  }
  const matched = await lookupPublishedInAccount(entry);
  return matched ? { status: "published", externalUrl: normalizeMatchedUrl(matched) } : null;
}

function isSuppressedByCooldown(recordId: string, url: string, isComplete: boolean, nowMs: number): boolean {
  const prev = rejectionByRecord.get(recordId);
  if (!prev || prev.url !== url || nowMs >= prev.untilMs) return false;
  if (isComplete && !prev.fromComplete) return false;
  return true;
}

async function handlePotentialPublish(tabId: number, url: string, isComplete: boolean): Promise<void> {
  const entries = await readWatchedTabs();
  const entry = entries.find((item) => item.tabId === tabId);
  if (!entry) return;

  const signal = classifyPostPublishUrl(entry.platformId, url, entry.initialUrl);
  if (!signal) return;
  if (inFlightRecords.has(entry.recordId)) {
    pendingUrlByRecord.set(entry.recordId, { tabId, url, isComplete });
    return;
  }
  if (isSuppressedByCooldown(entry.recordId, url, isComplete, Date.now())) return;

  inFlightRecords.add(entry.recordId);
  try {
    const config = await loadGatewayConfig();
    if (!config) return;
    const nowMs = Date.now();
    const outcome = await verifySignal(tabId, signal, entry, nowMs);
    if (!outcome) {
      rejectionByRecord.set(entry.recordId, {
        url,
        untilMs: Date.now() + REJECT_COOLDOWN_MS,
        fromComplete: isComplete,
      });
      return;
    }
    const reported = await reportPublishJob(config, entry.recordId, {
      status: outcome.status,
      ...(outcome.externalUrl ? { externalUrl: outcome.externalUrl } : {}),
    });
    if (!reported) return;
    rejectionByRecord.delete(entry.recordId);
    pendingUrlByRecord.delete(entry.recordId);
    await removeWatchedRecord(entry.recordId);
    await recordRecentPublishEvent({
      recordId: entry.recordId,
      platformId: entry.platformId,
      title: entry.title,
      status: outcome.status,
      externalUrl: outcome.externalUrl,
      updatedAt: nowMs,
    });
  } finally {
    inFlightRecords.delete(entry.recordId);
    const queued = pendingUrlByRecord.get(entry.recordId);
    if (queued) {
      pendingUrlByRecord.delete(entry.recordId);
      void handlePotentialPublish(queued.tabId, queued.url, queued.isComplete);
    }
  }
}

async function handleTabRemoved(tabId: number): Promise<void> {
  const removedIds = await removeWatchedTab(tabId);
  for (const id of removedIds) {
    rejectionByRecord.delete(id);
    pendingUrlByRecord.delete(id);
  }
}

export function installPublishCompletionWatcher(): void {
  if (installed) return;
  installed = true;

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const isComplete = changeInfo.status === "complete";
    const candidateUrl = changeInfo.url ?? (isComplete ? tab.url : undefined);
    if (!candidateUrl) return;
    void handlePotentialPublish(tabId, candidateUrl, isComplete);
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void handleTabRemoved(tabId);
  });
}
