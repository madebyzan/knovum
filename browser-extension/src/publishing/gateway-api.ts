import { withQuery } from "ufo";

import {
  buildAuthHeaders,
  buildGatewayBaseUrl,
  buildJsonAuthHeaders,
  getExtensionVersion,
  readGatewayError,
  type StoredGatewayConfig,
} from "../gateway/client";
import type {
  AdapterDispatchStatus,
  AdapterJob,
  AdapterPlatformId,
  JobProgressReport,
} from "./composer/adapter-contract";
import type { MetricsSyncReport, QueuedMetricsSyncJob } from "./metrics/metrics-contract";

export type PublishRecordStatus = AdapterDispatchStatus | "draft" | "queued" | "cancelled";

export interface PublishRecordMetrics {
  readonly views: number | null;
  readonly likes: number | null;
  readonly comments: number | null;
  readonly favorites: number | null;
  readonly shares: number | null;
  readonly viewsDelta: number | null;
  readonly likesDelta: number | null;
  readonly collectedAt: number;
}

export interface PublishRecordSummary {
  readonly recordId: string;
  readonly spaceId: string;
  readonly spaceTitle: string | null;
  readonly platformId: AdapterPlatformId;
  readonly deliveryChannel: "browser_extension" | "managed_chrome_cdp";
  readonly status: PublishRecordStatus;
  readonly title: string;
  readonly externalUrl: string | null;
  readonly scheduledAt: number | null;
  readonly publishedAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly latestMetrics: PublishRecordMetrics | null;
}

export interface PublishOverviewStats {
  readonly totalCount: number;
  readonly publishedCount: number;
  readonly scheduledCount: number;
  readonly draftCount: number;
  readonly totalViews: number;
  readonly viewsDelta: number;
  readonly totalEngagement: number;
  readonly lastSyncedAt: number | null;
}

export interface PublishRecordsFeed {
  readonly overview: PublishOverviewStats;
  readonly records: readonly PublishRecordSummary[];
}

export interface PublishMetricsSyncTriggerResult {
  readonly syncId: string;
  readonly phase: "queued" | "running" | "completed" | "failed";
  readonly targetCount: number;
  readonly updatedCount: number;
  readonly errorMessage: string | null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function reportPublishJob(
  config: StoredGatewayConfig,
  recordId: string,
  report: JobProgressReport,
): Promise<boolean> {
  try {
    const res = await fetch(
      `${buildGatewayBaseUrl(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/report`,
      {
        method: "POST",
        headers: buildJsonAuthHeaders(config.token),
        body: JSON.stringify({
          status: report.status,
          failureCategory: report.failureCategory ?? null,
          diagnostics: report.diagnostics ?? [],
          screenshotBase64: report.screenshotBase64 ?? null,
          stepMessage: report.stepMessage ?? null,
          externalUrl: report.externalUrl ?? null,
          errorMessage: report.errorMessage ?? null,
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    return res.ok;
  } catch {
    return false;
  }
}

export type GatewayHeartbeatResult =
  | { readonly ok: true; readonly desktopVersion?: string }
  | { readonly ok: false };

export async function sendGatewayHeartbeat(config: StoredGatewayConfig): Promise<GatewayHeartbeatResult> {
  try {
    const res = await fetch(`${buildGatewayBaseUrl(config.gatewayPort)}/publish/heartbeat`, {
      method: "POST",
      headers: buildJsonAuthHeaders(config.token),
      body: JSON.stringify({ extensionVersion: getExtensionVersion() }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return { ok: false };
    const body = (await res.json().catch(() => ({}))) as { companionExtensionVersion?: unknown };
    const desktopVersion =
      typeof body.companionExtensionVersion === "string" && body.companionExtensionVersion.trim()
        ? body.companionExtensionVersion.trim()
        : undefined;
    return desktopVersion ? { ok: true, desktopVersion } : { ok: true };
  } catch {
    return { ok: false };
  }
}

export interface PendingBridgeBatch {
  readonly jobs: AdapterJob[];
  readonly metricsJobs: QueuedMetricsSyncJob[];
}

export async function fetchPendingJobs(config: StoredGatewayConfig): Promise<PendingBridgeBatch | null> {
  try {
    const res = await fetch(`${buildGatewayBaseUrl(config.gatewayPort)}/publish/pending?waitMs=20000`, {
      headers: buildAuthHeaders(config.token),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      jobs?: AdapterJob[];
      metricsJobs?: QueuedMetricsSyncJob[];
    };
    return {
      jobs: data.jobs ?? [],
      metricsJobs: data.metricsJobs ?? [],
    };
  } catch {
    return null;
  }
}

export async function reportMetricsSync(
  config: StoredGatewayConfig,
  syncId: string,
  report: MetricsSyncReport,
): Promise<void> {
  try {
    await fetch(
      `${buildGatewayBaseUrl(config.gatewayPort)}/publish/metrics/${encodeURIComponent(syncId)}/report`,
      {
        method: "POST",
        headers: buildJsonAuthHeaders(config.token),
        body: JSON.stringify(report),
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch {
    // Desktop app may be temporarily unreachable.
  }
}

export async function fetchJobAssetBase64(
  config: StoredGatewayConfig,
  recordId: string,
  assetId: string,
): Promise<string | null> {
  try {
    const res = await fetch(
      `${buildGatewayBaseUrl(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/assets/${encodeURIComponent(assetId)}`,
      { headers: buildAuthHeaders(config.token), signal: AbortSignal.timeout(30_000) },
    );
    if (!res.ok) return null;
    return arrayBufferToBase64(await res.arrayBuffer());
  } catch {
    return null;
  }
}

export async function stageHostClipboard(
  config: StoredGatewayConfig,
  recordId: string,
  html: string | null,
  plainText: string,
): Promise<boolean> {
  try {
    const res = await fetch(
      `${buildGatewayBaseUrl(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/clipboard`,
      {
        method: "POST",
        headers: buildJsonAuthHeaders(config.token),
        body: JSON.stringify({ html, plainText }),
        signal: AbortSignal.timeout(8_000),
      },
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function restoreHostClipboard(config: StoredGatewayConfig, recordId: string): Promise<void> {
  try {
    await fetch(
      `${buildGatewayBaseUrl(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/clipboard/restore`,
      {
        method: "POST",
        headers: buildAuthHeaders(config.token),
        signal: AbortSignal.timeout(5_000),
      },
    );
  } catch {
    // Best-effort restore.
  }
}

export async function fetchPublishRecords(
  config: StoredGatewayConfig,
  options?: { readonly limit?: number; readonly platformId?: AdapterPlatformId },
): Promise<PublishRecordsFeed> {
  const url = withQuery(`${buildGatewayBaseUrl(config.gatewayPort)}/publish/records`, {
    ...(typeof options?.limit === "number" ? { limit: options.limit } : {}),
    ...(options?.platformId ? { platformId: options.platformId } : {}),
  });
  const res = await fetch(url, {
    headers: buildAuthHeaders(config.token),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(await readGatewayError(res, `Failed to load publish records (HTTP ${res.status})`));
  }
  return (await res.json()) as PublishRecordsFeed;
}

export async function triggerPublishMetricsSync(
  config: StoredGatewayConfig,
): Promise<PublishMetricsSyncTriggerResult> {
  const res = await fetch(`${buildGatewayBaseUrl(config.gatewayPort)}/publish/metrics/sync`, {
    method: "POST",
    headers: buildAuthHeaders(config.token),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(await readGatewayError(res, `Failed to start metrics sync (HTTP ${res.status})`));
  }
  const payload = (await res.json()) as { update: PublishMetricsSyncTriggerResult };
  return payload.update;
}
