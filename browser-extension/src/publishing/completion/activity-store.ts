import type { AdapterJob, AdapterPlatformId } from "../composer/adapter-contract";
import { derivePublishMatchText } from "../metrics/matching";

export const WATCHED_TABS_KEY = "knovum_watched_publish_tabs";
export const PENDING_REPORTS_KEY = "knovum_pending_publish_reports";
const WATCH_TTL_MS = 2 * 60 * 60 * 1000;
const PENDING_REPORT_TTL_MS = 24 * 60 * 60 * 1000;

let storageQueue: Promise<unknown> = Promise.resolve();

function enqueueStorageOp<T>(op: () => Promise<T>): Promise<T> {
  const next = storageQueue.then(op, op);
  storageQueue = next.catch(() => undefined);
  return next;
}

export interface WatchedPublishTab {
  readonly tabId: number;
  readonly recordId: string;
  readonly platformId: AdapterPlatformId;
  readonly title: string;
  readonly matchText: string;
  readonly scheduledAt: number | null;
  readonly initialUrl: string;
  readonly createdAt: number;
}

export interface PendingPublishReport {
  readonly recordId: string;
  readonly platformId: AdapterPlatformId;
  readonly title: string;
  readonly status: "published" | "scheduled";
  readonly externalUrl: string | null;
  readonly verifiedAt: number;
}

export async function readWatchedTabs(nowMs = Date.now()): Promise<WatchedPublishTab[]> {
  const raw = await chrome.storage.local.get(WATCHED_TABS_KEY);
  const list = raw[WATCHED_TABS_KEY];
  if (!Array.isArray(list)) return [];
  return (list as WatchedPublishTab[]).filter(
    (entry) =>
      typeof entry?.tabId === "number" &&
      typeof entry?.recordId === "string" &&
      nowMs - entry.createdAt < WATCH_TTL_MS,
  );
}

export async function writeWatchedTabs(entries: readonly WatchedPublishTab[]): Promise<void> {
  if (entries.length === 0) {
    await chrome.storage.local.remove(WATCHED_TABS_KEY);
    return;
  }
  await chrome.storage.local.set({ [WATCHED_TABS_KEY]: entries });
}

export function upsertWatchedTab(
  tabId: number,
  job: AdapterJob,
  initialUrl: string,
  nowMs = Date.now(),
): Promise<WatchedPublishTab> {
  return enqueueStorageOp(async () => {
    const matchText = derivePublishMatchText(job.platformId, job.payload);
    const entry: WatchedPublishTab = {
      tabId,
      recordId: job.recordId,
      platformId: job.platformId,
      title: job.payload.title.trim() || matchText.slice(0, 80),
      matchText,
      scheduledAt: job.payload.scheduledAt ?? null,
      initialUrl,
      createdAt: nowMs,
    };
    const current = await readWatchedTabs(nowMs);
    const filtered = current.filter((item) => item.tabId !== tabId && item.recordId !== job.recordId);
    filtered.unshift(entry);
    await writeWatchedTabs(filtered);
    return entry;
  });
}

export function removeWatchedTab(tabId: number): Promise<string[]> {
  return enqueueStorageOp(async () => {
    const current = await readWatchedTabs();
    const removed = current.filter((item) => item.tabId === tabId).map((item) => item.recordId);
    if (removed.length > 0) {
      await writeWatchedTabs(current.filter((item) => item.tabId !== tabId));
    }
    return removed;
  });
}

export function removeWatchedRecord(recordId: string): Promise<void> {
  return enqueueStorageOp(async () => {
    const current = await readWatchedTabs();
    const next = current.filter((item) => item.recordId !== recordId);
    if (next.length !== current.length) {
      await writeWatchedTabs(next);
    }
  });
}

export async function readPendingPublishReports(nowMs = Date.now()): Promise<PendingPublishReport[]> {
  const raw = await chrome.storage.local.get(PENDING_REPORTS_KEY);
  const list = raw[PENDING_REPORTS_KEY];
  if (!Array.isArray(list)) return [];
  return (list as PendingPublishReport[]).filter(
    (entry) =>
      typeof entry?.recordId === "string" &&
      (entry.status === "published" || entry.status === "scheduled") &&
      typeof entry.verifiedAt === "number" &&
      nowMs - entry.verifiedAt < PENDING_REPORT_TTL_MS,
  );
}

async function writePendingPublishReports(entries: readonly PendingPublishReport[]): Promise<void> {
  if (entries.length === 0) {
    await chrome.storage.local.remove(PENDING_REPORTS_KEY);
    return;
  }
  await chrome.storage.local.set({ [PENDING_REPORTS_KEY]: entries });
}

export function enqueuePendingPublishReport(report: PendingPublishReport): Promise<void> {
  return enqueueStorageOp(async () => {
    const current = await readPendingPublishReports(report.verifiedAt);
    const next = [...current.filter((item) => item.recordId !== report.recordId), report];
    await writePendingPublishReports(next);
  });
}

export function removePendingPublishReport(recordId: string): Promise<void> {
  return enqueueStorageOp(async () => {
    const current = await readPendingPublishReports();
    const next = current.filter((item) => item.recordId !== recordId);
    if (next.length !== current.length) {
      await writePendingPublishReports(next);
    }
  });
}
