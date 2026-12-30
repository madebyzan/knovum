import { type BrowserDriver, runSequential } from "../drivers/driver-contract";
import { getMetricsCollector } from "./collectors";
import { matchTargetsToPosts } from "./matching";
import type {
  CollectedRecordMetrics,
  MetricsPlatformOutcome,
  MetricsSyncReport,
  MetricsSyncTarget,
  PlatformMetricsCollection,
  QueuedMetricsSyncJob,
} from "./metrics-contract";

export interface RunMetricsSyncOptions {
  driver: BrowserDriver;
  job: QueuedMetricsSyncJob;
  report: (report: MetricsSyncReport) => Promise<void> | void;
}

function groupTargetsByPlatform(targets: readonly MetricsSyncTarget[]): Map<string, MetricsSyncTarget[]> {
  const byPlatform = new Map<string, MetricsSyncTarget[]>();
  for (const target of targets) {
    const list = byPlatform.get(target.platformId) ?? [];
    list.push(target);
    byPlatform.set(target.platformId, list);
  }
  return byPlatform;
}

function countBackfilledUrls(
  targets: readonly MetricsSyncTarget[],
  matched: readonly CollectedRecordMetrics[],
): number {
  const byId = new Map(targets.map((t) => [t.recordId, t]));
  let count = 0;
  for (const item of matched) {
    const orig = byId.get(item.recordId);
    if (item.externalUrl && orig && item.externalUrl !== orig.externalUrl) count++;
  }
  return count;
}

function emptyOutcome(
  platformId: string,
  status: MetricsPlatformOutcome["status"],
  message: string | null = null,
): { items: CollectedRecordMetrics[]; outcome: MetricsPlatformOutcome } {
  return {
    items: [],
    outcome: { platformId, status, matchedCount: 0, backfilledUrls: 0, message },
  };
}

function finalizeCollectResult(
  platformId: string,
  targets: readonly MetricsSyncTarget[],
  res: PlatformMetricsCollection,
): { items: CollectedRecordMetrics[]; outcome: MetricsPlatformOutcome } {
  if (res.status !== "ok") {
    return emptyOutcome(
      platformId,
      res.status === "not_logged_in" ? "not_logged_in" : "failed",
      res.message ?? null,
    );
  }
  const matched = res.items ? [...res.items] : matchTargetsToPosts(platformId, targets, res.posts ?? []);
  return {
    items: matched,
    outcome: {
      platformId,
      status: matched.length > 0 ? "synced" : "no_matches",
      matchedCount: matched.length,
      backfilledUrls: countBackfilledUrls(targets, matched),
      message: res.message ?? null,
    },
  };
}

async function collectSinglePlatform(
  driver: BrowserDriver,
  platformId: string,
  targets: readonly MetricsSyncTarget[],
): Promise<{ items: CollectedRecordMetrics[]; outcome: MetricsPlatformOutcome }> {
  const collector = getMetricsCollector(platformId);
  if (!collector) {
    return emptyOutcome(
      platformId,
      "unsupported",
      "Creator studio analytics sync is not available for this platform",
    );
  }
  try {
    return finalizeCollectResult(platformId, targets, await collector.collect(driver, targets));
  } catch (err) {
    return emptyOutcome(platformId, "failed", err instanceof Error ? err.message : String(err));
  }
}

export async function runMetricsSync(options: RunMetricsSyncOptions): Promise<void> {
  const { driver, job, report } = options;
  const byPlatform = groupTargetsByPlatform(job.targets);
  const platforms = [...byPlatform.keys()];
  const allItems: CollectedRecordMetrics[] = [];
  const outcomes: MetricsPlatformOutcome[] = [];

  await report({
    phase: "running",
    stepMessage: `Syncing ${platforms.length} platform(s)...`,
    items: [],
    platformOutcomes: [],
    errorMessage: null,
  });

  await runSequential(platforms, async (platformId, idx) => {
    await report({
      phase: "running",
      stepMessage: `Reading ${platformId} (${idx + 1}/${platforms.length})...`,
      items: [],
      platformOutcomes: [...outcomes],
      errorMessage: null,
    });
    const { items, outcome } = await collectSinglePlatform(driver, platformId, byPlatform.get(platformId)!);
    allItems.push(...items);
    outcomes.push(outcome);
  });

  await report({
    phase: "completed",
    stepMessage: `Synced ${allItems.length} record(s) across ${platforms.length} platform(s)`,
    items: allItems,
    platformOutcomes: outcomes,
    errorMessage: null,
  });
}
