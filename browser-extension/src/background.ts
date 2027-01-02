import { installCaptureContextMenuListener, syncCaptureContextMenus } from "./capture/context-menu";
import { reloadExtensionIfUpdateReady, wasAutoReloadAttempted } from "./gateway/auto-update";
import {
  clearGatewayConfig,
  DEFAULT_GATEWAY_PORT,
  type GatewayPairResult,
  getExtensionVersion,
  isNewerVersion,
  loadGatewayConfig,
  pairWithGateway,
  probeGatewayHealth,
  requestCompanionApproval,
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
let latestDesktopVersion: string | undefined;
let activeConnectRequest: Promise<BridgePairReply> | null = null;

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
  onIdle: () => {
    void reloadExtensionIfUpdateReady(latestDesktopVersion, () => dispatcher.isBusy()).catch(() => undefined);
  },
});

async function finalizePairing(result: GatewayPairResult): Promise<BridgePairReply> {
  if (!result.ok) return result;
  const heartbeat = await sendGatewayHeartbeat(result.config);
  if (heartbeat.ok) {
    latestDesktopVersion = heartbeat.desktopVersion;
    void flushPendingPublishReports(result.config).catch(() => undefined);
  }
  ensurePolling();
  return {
    ok: true,
    ...(result.config.clientName ? { clientName: result.config.clientName } : {}),
  };
}

async function handleConnectRequest(port: number): Promise<BridgePairReply> {
  if (activeConnectRequest) return activeConnectRequest;
  activeConnectRequest = requestCompanionApproval(port)
    .then((result) => finalizePairing(result))
    .finally(() => {
      activeConnectRequest = null;
    });
  return activeConnectRequest;
}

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

async function refreshGatewaySession(config: StoredGatewayConfig): Promise<{
  readonly ok: boolean;
  readonly desktopVersion?: string;
}> {
  const heartbeat = await sendGatewayHeartbeat(config);
  if (!heartbeat.ok) return { ok: false };
  latestDesktopVersion = heartbeat.desktopVersion;
  await reloadExtensionIfUpdateReady(heartbeat.desktopVersion, () => dispatcher.isBusy());
  void flushPendingPublishReports(config).catch(() => undefined);
  ensurePolling();
  return heartbeat;
}

async function buildPairedStatusReply(
  config: StoredGatewayConfig,
  extensionVersion: string,
): Promise<BridgeStatusReply> {
  const heartbeat = await refreshGatewaySession(config);
  const desktopVersion = heartbeat.ok ? heartbeat.desktopVersion : undefined;
  const updateAvailable = Boolean(desktopVersion && isNewerVersion(desktopVersion, extensionVersion));
  const manualReloadRequired =
    updateAvailable && desktopVersion ? await wasAutoReloadAttempted(desktopVersion) : false;
  return {
    paired: true,
    connected: heartbeat.ok,
    port: config.gatewayPort,
    extensionVersion,
    ...(desktopVersion ? { desktopVersion } : {}),
    ...(updateAvailable ? { updateAvailable } : {}),
    ...(manualReloadRequired ? { manualReloadRequired } : {}),
    ...(config.clientName ? { clientName: config.clientName } : {}),
  };
}

async function handleStatusRequest(): Promise<BridgeStatusReply> {
  const extensionVersion = getExtensionVersion();
  const config = await loadGatewayConfig();
  if (config) return buildPairedStatusReply(config, extensionVersion);
  const health = await probeGatewayHealth(DEFAULT_GATEWAY_PORT);
  return {
    paired: false,
    connected: false,
    port: DEFAULT_GATEWAY_PORT,
    desktopReachable: health.ok,
    extensionVersion,
    ...(health.version ? { desktopVersion: health.version } : {}),
  };
}

function resolvePort(rawPort: number | undefined): number {
  return rawPort === undefined ? DEFAULT_GATEWAY_PORT : Number(rawPort);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !isBridgeMessage(message)) return false;
  switch (message.type) {
    case "knovum-bridge-pair":
      return respondAsync(
        pairWithGateway(resolvePort(message.port), String(message.code || "")).then(finalizePairing),
        sendResponse,
      );
    case "knovum-bridge-connect":
      return respondAsync(handleConnectRequest(resolvePort(message.port)), sendResponse);
    case "knovum-bridge-status":
      return respondAsync(handleStatusRequest(), sendResponse);
    case "knovum-bridge-disconnect":
      return respondAsync<BridgeDisconnectReply>(
        clearGatewayConfig().then(() => ({ ok: true })),
        sendResponse,
      );
  }
});

async function refreshConfiguredGateway(): Promise<void> {
  const config = await loadGatewayConfig();
  if (config) await refreshGatewaySession(config);
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) void refreshConfiguredGateway().catch(() => undefined);
});

async function requestInitialApproval(): Promise<void> {
  if (await loadGatewayConfig()) return;
  const health = await probeGatewayHealth(DEFAULT_GATEWAY_PORT);
  if (health.ok) void handleConnectRequest(DEFAULT_GATEWAY_PORT).catch(() => undefined);
}

function startServices(): void {
  void ensureKeepaliveAlarm().catch(() => undefined);
  void refreshConfiguredGateway().catch(() => undefined);
}

function bootExtensionServices(): void {
  void syncCaptureContextMenus().catch(() => undefined);
  startServices();
}

installPublishCompletionWatcher();
installCaptureContextMenuListener();
chrome.runtime.onStartup.addListener(bootExtensionServices);
chrome.runtime.onInstalled.addListener((details) => {
  bootExtensionServices();
  if (details?.reason === "install") void requestInitialApproval();
});
startServices();
