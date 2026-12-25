import { getPlatformAdapterV2 } from "./adapters/registry";
import { sleep } from "./drivers/driver-contract";
import { createExtensionCdpDriver } from "./drivers/extension-cdp-driver";
import type { AdapterJob } from "./engine/adapter-contract";
import { runPublishAdapterV2 } from "./engine/runner";
import {
  DEFAULT_GATEWAY_PORT,
  fetchJobAssetBase64,
  fetchPendingJobs,
  GATEWAY_STORAGE_KEY,
  gatewayBase,
  loadGatewayConfig,
  reportMetricsSync,
  reportPublishJob,
  restoreHostClipboard,
  sendGatewayHeartbeat,
  stageHostClipboard,
  type StoredGatewayConfig,
} from "./gateway-client";
import { runMetricsSyncV2 } from "./metrics/runner";
import type { QueuedMetricsSyncJob } from "./metrics/types";

const ALARM_NAME = "knovum-publish-keepalive";
let pollingActive = false;

async function dispatchJob(config: StoredGatewayConfig, job: AdapterJob): Promise<void> {
  const adapter = getPlatformAdapterV2(job.platformId);
  if (!adapter) {
    await reportPublishJob(config, job.recordId, {
      status: "failed",
      failureCategory: "unknown",
      errorMessage: `No adapter registered for platform ${job.platformId}`,
      stepMessage: `Unsupported platform: ${job.platformId}`,
    });
    return;
  }

  const driver = createExtensionCdpDriver({
    writeHostClipboard: (html, plainText) => stageHostClipboard(config, job.recordId, html, plainText),
    restoreHostClipboard: () => restoreHostClipboard(config, job.recordId),
  });

  await runPublishAdapterV2({
    driver,
    adapter,
    job,
    readAssetBase64: (asset) => fetchJobAssetBase64(config, job.recordId, asset.assetId),
    report: (report) => reportPublishJob(config, job.recordId, report),
  });
}

async function dispatchMetricsSyncJob(config: StoredGatewayConfig, job: QueuedMetricsSyncJob): Promise<void> {
  const driver = createExtensionCdpDriver({
    writeHostClipboard: async () => false,
    restoreHostClipboard: async () => undefined,
  });
  await runMetricsSyncV2({
    driver,
    job,
    report: (report) => reportMetricsSync(config, job.syncId, report),
  });
}

async function pollStep(): Promise<void> {
  const config = await loadGatewayConfig();
  if (!config) {
    pollingActive = false;
    return;
  }
  const batch = await fetchPendingJobs(config);
  if (batch) {
    for (const job of batch.jobs) void dispatchJob(config, job);
    for (const metricsJob of batch.metricsJobs) void dispatchMetricsSyncJob(config, metricsJob);
  } else {
    await sleep(1_500);
  }
  void pollStep();
}

function ensurePolling(): void {
  if (pollingActive) return;
  pollingActive = true;
  void pollStep();
}

async function readPairError(res: Response): Promise<string> {
  const err = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
  const code = err.error?.code;
  const message = err.error?.message;
  if (code && message) return `${message} (${code})`;
  return message || code || `HTTP ${res.status}`;
}

async function handlePairRequest(port: number, code: string) {
  try {
    const res = await fetch(`${gatewayBase(port)}/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code.trim() }),
    });
    if (!res.ok) return { ok: false, error: await readPairError(res) };
    const issued = (await res.json()) as { token: string; client?: { name?: string } };
    const config: StoredGatewayConfig = {
      gatewayPort: port,
      token: issued.token,
      clientName: issued.client?.name,
    };
    await chrome.storage.local.set({ [GATEWAY_STORAGE_KEY]: config });
    await sendGatewayHeartbeat(config);
    ensurePolling();
    return { ok: true, clientName: config.clientName };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

async function handleStatusRequest() {
  const config = await loadGatewayConfig();
  if (!config) return { paired: false, connected: false, port: DEFAULT_GATEWAY_PORT };
  const connected = await sendGatewayHeartbeat(config);
  if (connected) ensurePolling();
  return { paired: true, connected, port: config.gatewayPort, clientName: config.clientName };
}

function respondAsync<T>(promise: Promise<T>, sendResponse: (value: T) => void): true {
  void promise.then((reply) => {
    sendResponse(reply);
    return reply;
  });
  return true;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  switch (message?.type) {
    case "knovum-publish-pair":
      return respondAsync(
        handlePairRequest(Number(message.port) || DEFAULT_GATEWAY_PORT, String(message.code || "")),
        sendResponse,
      );
    case "knovum-publish-status":
      return respondAsync(handleStatusRequest(), sendResponse);
    case "knovum-publish-disconnect":
      return respondAsync(
        chrome.storage.local.remove(GATEWAY_STORAGE_KEY).then(() => ({ ok: true })),
        sendResponse,
      );
    default:
      return false;
  }
});

chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  void loadGatewayConfig().then(async (cfg) => {
    if (cfg && (await sendGatewayHeartbeat(cfg))) ensurePolling();
    return undefined;
  });
});

chrome.runtime.onStartup.addListener(ensurePolling);
chrome.runtime.onInstalled.addListener(ensurePolling);
ensurePolling();
