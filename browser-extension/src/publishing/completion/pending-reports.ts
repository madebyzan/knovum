import { loadGatewayConfig, type StoredGatewayConfig } from "../../gateway/client";
import { runSequential } from "../drivers/driver-contract";
import { reportPublishJob } from "../gateway-api";
import {
  enqueuePendingPublishReport,
  readPendingPublishReports,
  removePendingPublishReport,
  type WatchedPublishTab,
} from "./activity-store";

export interface VerifiedPublishOutcome {
  readonly status: "published" | "scheduled";
  readonly externalUrl: string | null;
}

export async function flushPendingPublishReports(
  configOverride?: StoredGatewayConfig | null,
): Promise<number> {
  const config = configOverride === undefined ? await loadGatewayConfig() : configOverride;
  if (!config) return 0;
  const pending = await readPendingPublishReports();
  let flushed = 0;
  let reachable = true;

  await runSequential(pending, async (item) => {
    if (!reachable) return;
    const reported = await reportPublishJob(config, item.recordId, {
      status: item.status,
      ...(item.externalUrl ? { externalUrl: item.externalUrl } : {}),
    });
    if (!reported) {
      reachable = false;
      return;
    }
    await removePendingPublishReport(item.recordId);
    flushed += 1;
  });
  return flushed;
}

export async function reportOrPersistVerifiedOutcome(
  config: StoredGatewayConfig | null,
  entry: WatchedPublishTab,
  outcome: VerifiedPublishOutcome,
  nowMs: number,
): Promise<boolean> {
  const reported = config
    ? await reportPublishJob(config, entry.recordId, {
        status: outcome.status,
        ...(outcome.externalUrl ? { externalUrl: outcome.externalUrl } : {}),
      })
    : false;
  if (!reported) {
    await enqueuePendingPublishReport({
      recordId: entry.recordId,
      platformId: entry.platformId,
      title: entry.title,
      status: outcome.status,
      externalUrl: outcome.externalUrl,
      verifiedAt: nowMs,
    });
  }
  return reported;
}
