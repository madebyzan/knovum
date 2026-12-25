import type { AdapterJob, JobProgressReport } from "./engine/adapter-contract";
import type { MetricsSyncReport, QueuedMetricsSyncJob } from "./metrics/types";

export interface StoredGatewayConfig {
  gatewayPort: number;
  token: string;
  clientName?: string;
}

export const DEFAULT_GATEWAY_PORT = 47821;
export const EXTENSION_VERSION = "2.0.0";
export const GATEWAY_STORAGE_KEY = "knovumPublishBridgeConfig";

export function gatewayBase(port: number): string {
  return `http://127.0.0.1:${port}/api/v1`;
}

export async function loadGatewayConfig(): Promise<StoredGatewayConfig | null> {
  const result = await chrome.storage.local.get(GATEWAY_STORAGE_KEY);
  const raw = result[GATEWAY_STORAGE_KEY] as StoredGatewayConfig | undefined;
  if (!raw?.token) return null;
  return {
    gatewayPort: raw.gatewayPort || DEFAULT_GATEWAY_PORT,
    token: raw.token,
    clientName: raw.clientName,
  };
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
): Promise<void> {
  try {
    await fetch(`${gatewayBase(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/report`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: report.status,
        failureCategory: report.failureCategory ?? null,
        diagnostics: report.diagnostics ?? [],
        screenshotBase64: report.screenshotBase64 ?? null,
        stepMessage: report.stepMessage ?? null,
        externalUrl: report.externalUrl ?? null,
        errorMessage: report.errorMessage ?? null,
      }),
    });
  } catch {
    // Desktop app may be temporarily unreachable.
  }
}

export async function sendGatewayHeartbeat(config: StoredGatewayConfig): Promise<boolean> {
  try {
    const res = await fetch(`${gatewayBase(config.gatewayPort)}/publish/heartbeat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ extensionVersion: EXTENSION_VERSION }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface PendingBridgeBatch {
  readonly jobs: AdapterJob[];
  readonly metricsJobs: QueuedMetricsSyncJob[];
}

export async function fetchPendingJobs(config: StoredGatewayConfig): Promise<PendingBridgeBatch | null> {
  try {
    const res = await fetch(`${gatewayBase(config.gatewayPort)}/publish/pending?waitMs=20000`, {
      headers: { Authorization: `Bearer ${config.token}` },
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
    await fetch(`${gatewayBase(config.gatewayPort)}/publish/metrics/${encodeURIComponent(syncId)}/report`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(report),
    });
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
      `${gatewayBase(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/assets/${encodeURIComponent(assetId)}`,
      { headers: { Authorization: `Bearer ${config.token}` } },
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
      `${gatewayBase(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/clipboard`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ html, plainText }),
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
      `${gatewayBase(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/clipboard/restore`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${config.token}` },
      },
    );
  } catch {
    // Best-effort restore.
  }
}
