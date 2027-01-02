import { installCaptureContextMenuListener, syncCaptureContextMenus } from "./capture/context-menu";
import {
  clearGatewayConfig,
  DEFAULT_GATEWAY_PORT,
  getExtensionVersion,
  isNewerVersion,
  loadGatewayConfig,
  pairWithGateway,
  type StoredGatewayConfig,
} from "./gateway/client";
import {
  type BridgeDisconnectReply,
  type BridgePairReply,
  type BridgeStatusReply,
  isBridgeMessage,
  notifyPublishFeedUpdated,
} from "./gateway/messages";
import { getPlatformAdapter } from "./publishing/adapters/registry";
import { flushPendingPublishReports } from "./publishing/completion/pending-reports";
import { installPublishCompletionWatcher, watchFilledPublishTab } from "./publishing/completion/watcher";
import type { AdapterJob } from "./publishing/composer/adapter-contract";
import { runPublishAdapter } from "./publishing/composer/runner";
import { sleep } from "./publishing/drivers/driver-contract";
import { createExtensionCdpDriver } from "./publishing/drivers/extension-cdp-driver";
import {
  fetchJobAssetBase64,
  fetchPendingJobs,
  reportMetricsSync,
  reportPublishJob,
  restoreHostClipboard,
  sendGatewayHeartbeat,
  stageHostClipboard,
} from "./publishing/gateway-api";
import { createBridgeJobDispatcher, respondAsync } from "./publishing/job-dispatcher";
import type { QueuedMetricsSyncJob } from "./publishing/metrics/metrics-contract";
import { runMetricsSync } from "./publishing/metrics/runner";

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
      notifyPublishFeedUpdated();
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
  const driver = createExtensionCdpDriver();
  await runMetricsSync({
    driver,
    job,
    report: async (report) => {
      await reportMetricsSync(config, job.syncId, report);
      if (report.phase === "completed" || report.phase === "failed") {
        notifyPublishFeedUpdated();
      }
    },
  });
}

const dispatcher = createBridgeJobDispatcher({
  runPublish: dispatchJob,
  runMetrics: dispatchMetricsSyncJob,
});

async function pollStep(): Promise<void> {
  let shouldContinue = false;
  try {
    const config = await loadGatewayConfig();
    if (!config) return;
    const batch = await fetchPendingJobs(config);
    if (batch) {
      for (const job of batch.jobs) dispatcher.enqueuePublish(config, job);
      for (const metricsJob of batch.metricsJobs) dispatcher.enqueueMetrics(config, metricsJob);
    } else {
      await sleep(1_500);
    }
    shouldContinue = true;
  } catch {
    await sleep(1_500);
    shouldContinue = true;
  } finally {
    pollingActive = false;
  }
  if (shouldContinue) ensurePolling();
}

function ensurePolling(): void {
  if (pollingActive) return;
  pollingActive = true;
  void pollStep().catch(() => {
    pollingActive = false;
  });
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
  if ((await sendGatewayHeartbeat(result.config)).ok) {
    void flushPendingPublishReports(result.config).catch(() => undefined);
  }
  ensurePolling();
  return {
    ok: true,
    ...(result.config.clientName ? { clientName: result.config.clientName } : {}),
  };
}

async function handleStatusRequest(): Promise<BridgeStatusReply> {
  const extensionVersion = getExtensionVersion();
  const config = await loadGatewayConfig();
  if (!config) return { paired: false, connected: false, port: DEFAULT_GATEWAY_PORT, extensionVersion };
  const heartbeat = await sendGatewayHeartbeat(config);
  if (heartbeat.ok) {
    void flushPendingPublishReports(config).catch(() => undefined);
    ensurePolling();
  }
  const desktopVersion = heartbeat.ok ? heartbeat.desktopVersion : undefined;
  const updateAvailable = Boolean(desktopVersion && isNewerVersion(desktopVersion, extensionVersion));
  return {
    paired: true,
    connected: heartbeat.ok,
    port: config.gatewayPort,
    extensionVersion,
    ...(desktopVersion ? { desktopVersion } : {}),
    ...(updateAvailable ? { updateAvailable } : {}),
    ...(config.clientName ? { clientName: config.clientName } : {}),
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !isBridgeMessage(message)) return false;
  switch (message.type) {
    case "knovum-bridge-pair":
      return respondAsync(
        handlePairRequest(
          message.port === undefined ? DEFAULT_GATEWAY_PORT : Number(message.port),
          String(message.code || ""),
        ),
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
  void loadGatewayConfig()
    .then(async (cfg) => {
      if (cfg && (await sendGatewayHeartbeat(cfg)).ok) {
        await flushPendingPublishReports(cfg);
        ensurePolling();
      }
      return undefined;
    })
    .catch(() => undefined);
});

function startServices(): void {
  void ensureKeepaliveAlarm().catch(() => undefined);
  void flushPendingPublishReports().catch(() => undefined);
  ensurePolling();
}

function handleLifecycleBoot(): void {
  void syncCaptureContextMenus().catch(() => undefined);
  startServices();
}

installPublishCompletionWatcher();
installCaptureContextMenuListener();
chrome.runtime.onStartup.addListener(handleLifecycleBoot);
chrome.runtime.onInstalled.addListener(handleLifecycleBoot);
startServices();
