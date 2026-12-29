import { installCaptureContextMenuListener, syncCaptureContextMenus } from "./capture/context-menu";
import {
  clearGatewayConfig,
  DEFAULT_GATEWAY_PORT,
  loadGatewayConfig,
  pairWithGateway,
  type StoredGatewayConfig,
} from "./gateway/client";
import {
  type BridgeDisconnectReply,
  type BridgePairReply,
  type BridgeStatusReply,
  isBridgeMessage,
} from "./gateway/messages";
import { getPlatformAdapter } from "./publishing/adapters/registry";
import { installPublishCompletionWatcher, watchFilledPublishTab } from "./publishing/completion/watcher";
import { sleep } from "./publishing/drivers/driver-contract";
import { createExtensionCdpDriver } from "./publishing/drivers/extension-cdp-driver";
import type { AdapterJob } from "./publishing/engine/adapter-contract";
import { runPublishAdapter } from "./publishing/engine/runner";
import {
  fetchJobAssetBase64,
  fetchPendingJobs,
  reportMetricsSync,
  reportPublishJob,
  restoreHostClipboard,
  sendGatewayHeartbeat,
  stageHostClipboard,
} from "./publishing/gateway-api";
import { runMetricsSync } from "./publishing/metrics/runner";
import type { QueuedMetricsSyncJob } from "./publishing/metrics/types";

const ALARM_NAME = "knovum-bridge-keepalive";
let pollingActive = false;

async function dispatchJob(config: StoredGatewayConfig, job: AdapterJob): Promise<void> {
  const adapter = getPlatformAdapter(job.platformId);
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

  await runPublishAdapter({
    driver,
    adapter,
    job,
    readAssetBase64: (asset) => fetchJobAssetBase64(config, job.recordId, asset.assetId),
    report: async (report) => {
      await reportPublishJob(config, job.recordId, report);
    },
    onDraftReady: async (tabId, finalUrl) => {
      const numericTabId = Number(tabId);
      if (Number.isInteger(numericTabId)) {
        await watchFilledPublishTab(numericTabId, job, finalUrl);
      }
    },
  });
}

async function dispatchMetricsSyncJob(config: StoredGatewayConfig, job: QueuedMetricsSyncJob): Promise<void> {
  const driver = createExtensionCdpDriver({
    writeHostClipboard: async () => false,
    restoreHostClipboard: async () => undefined,
  });
  await runMetricsSync({
    driver,
    job,
    report: (report) => reportMetricsSync(config, job.syncId, report),
  });
}

async function pollStep(): Promise<void> {
  let shouldContinue = false;
  try {
    const config = await loadGatewayConfig();
    if (!config) return;
    const batch = await fetchPendingJobs(config);
    if (batch) {
      for (const job of batch.jobs) void dispatchJob(config, job);
      for (const metricsJob of batch.metricsJobs) void dispatchMetricsSyncJob(config, metricsJob);
    } else {
      await sleep(1_500);
    }
    shouldContinue = true;
  } finally {
    pollingActive = false;
  }
  if (shouldContinue) ensurePolling();
}

function ensurePolling(): void {
  if (pollingActive) return;
  pollingActive = true;
  void pollStep();
}

async function ensureKeepaliveAlarm(): Promise<void> {
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing) {
    await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
  }
}

async function handlePairRequest(port: number, code: string): Promise<BridgePairReply> {
  const result = await pairWithGateway(port, code);
  if (!result.ok) return result;
  await sendGatewayHeartbeat(result.config);
  ensurePolling();
  return {
    ok: true,
    ...(result.config.clientName ? { clientName: result.config.clientName } : {}),
  };
}

async function handleStatusRequest(): Promise<BridgeStatusReply> {
  const config = await loadGatewayConfig();
  if (!config) return { paired: false, connected: false, port: DEFAULT_GATEWAY_PORT };
  const connected = await sendGatewayHeartbeat(config);
  if (connected) ensurePolling();
  return {
    paired: true,
    connected,
    port: config.gatewayPort,
    ...(config.clientName ? { clientName: config.clientName } : {}),
  };
}

function respondAsync<T>(promise: Promise<T>, sendResponse: (value: T) => void): true {
  void promise.then((reply) => {
    sendResponse(reply);
    return reply;
  });
  return true;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !isBridgeMessage(message)) return false;
  switch (message.type) {
    case "knovum-bridge-pair":
      return respondAsync(
        handlePairRequest(Number(message.port) || DEFAULT_GATEWAY_PORT, String(message.code || "")),
        sendResponse,
      );
    case "knovum-bridge-status":
      return respondAsync(handleStatusRequest(), sendResponse);
    case "knovum-bridge-disconnect":
      return respondAsync<BridgeDisconnectReply>(
        clearGatewayConfig().then(() => ({ ok: true })),
        sendResponse,
      );
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  void loadGatewayConfig().then(async (cfg) => {
    if (cfg && (await sendGatewayHeartbeat(cfg))) ensurePolling();
    return undefined;
  });
});

function startServices(): void {
  void ensureKeepaliveAlarm();
  ensurePolling();
}

function onLifecycleBoot(): void {
  void syncCaptureContextMenus();
  startServices();
}

installPublishCompletionWatcher();
installCaptureContextMenuListener();
chrome.runtime.onStartup.addListener(onLifecycleBoot);
chrome.runtime.onInstalled.addListener(onLifecycleBoot);
startServices();
