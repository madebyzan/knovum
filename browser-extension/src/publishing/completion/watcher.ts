import { loadGatewayConfig } from "../../gateway/client";
import { notifyPublishFeedUpdated } from "../../gateway/messages";
import type { AdapterJob, AdapterPlatformId } from "../composer/adapter-contract";
import { sleep } from "../drivers/driver-contract";
import { createExtensionCdpDriver } from "../drivers/extension-cdp-driver";
import { getMetricsCollector } from "../metrics/collectors";
import { matchTargetsToPosts } from "../metrics/matching";
import type { CollectedRecordMetrics, MetricsSyncTarget } from "../metrics/metrics-contract";
import { hasScheduledXPost } from "../metrics/platforms/x";
import {
  readWatchedTabs,
  removeWatchedRecord,
  removeWatchedTab,
  upsertWatchedTab,
  type WatchedPublishTab,
} from "./activity-store";
import { verifyDirectPostTab, verifyScheduledListTab } from "./page-verifier";
import { reportOrPersistVerifiedOutcome, type VerifiedPublishOutcome } from "./pending-reports";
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
  await upsertWatchedTab(tabId, job, initialUrl);
  notifyPublishFeedUpdated();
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

function normalizeMatchedUrl(matched: CollectedRecordMetrics | null): string | null {
  return matched?.externalUrl?.trim() || null;
}

async function verifyScheduledInAccount(tabId: number, entry: WatchedPublishTab): Promise<boolean> {
  const matchText = (entry.matchText || entry.title).trim();
  if (!matchText) return false;
  if (entry.platformId === "x") {
    await sleep(LANDING_SETTLE_DELAY_MS);
    return hasScheduledXPost(createExtensionCdpDriver(), matchText).catch(() => false);
  }
  await sleep(LANDING_SETTLE_DELAY_MS);
  if (await verifyScheduledListTab({ tabId, matchText })) return true;
  await sleep(DIRECT_VERIFY_RETRY_DELAY_MS);
  return verifyScheduledListTab({ tabId, matchText });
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
    const confirmed = await verifyScheduledInAccount(tabId, entry);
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
    await reportOrPersistVerifiedOutcome(config, entry, outcome, nowMs);
    rejectionByRecord.delete(entry.recordId);
    pendingUrlByRecord.delete(entry.recordId);
    await removeWatchedRecord(entry.recordId);
    notifyPublishFeedUpdated();
  } finally {
    inFlightRecords.delete(entry.recordId);
    const queued = pendingUrlByRecord.get(entry.recordId);
    if (queued) {
      pendingUrlByRecord.delete(entry.recordId);
      void handlePotentialPublish(queued.tabId, queued.url, queued.isComplete).catch(() => undefined);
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
    void handlePotentialPublish(tabId, candidateUrl, isComplete).catch(() => undefined);
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void handleTabRemoved(tabId).catch(() => undefined);
  });
}
