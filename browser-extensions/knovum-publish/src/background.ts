import type { AdapterRunJob } from "./adapters/adapter-contract";
import { sleep } from "./adapters/dom-primitives";
import { attachCdp, type CdpBridgeAction, detachCdp, runCdpAction } from "./cdp-driver";
import {
  DEFAULT_GATEWAY_PORT,
  fetchJobAssetBlobs,
  fetchPendingJobs,
  GATEWAY_STORAGE_KEY,
  gatewayBase,
  loadGatewayConfig,
  type PendingGatewayJob,
  reportPublishJob,
  sendGatewayHeartbeat,
  type StoredGatewayConfig,
} from "./gateway-client";
import { executePublishAdapter, waitForPostLoginNavigation, waitForTabReady } from "./tab-injector";

const ALARM_NAME = "knovum-publish-keepalive";
let pollingActive = false;

async function dispatchJobToBrowserTab(config: StoredGatewayConfig, job: PendingGatewayJob): Promise<void> {
  await reportPublishJob(config, job.recordId, {
    status: "opening_browser",
    stepMessage: "Opening platform tab in your browser…",
  });
  const tab = await chrome.tabs.create({ url: job.composeUrl, active: true });
  if (!tab.id) {
    await reportPublishJob(config, job.recordId, { status: "failed", errorMessage: "Failed to open tab" });
    return;
  }
  const [assets] = await Promise.all([
    fetchJobAssetBlobs(config, job.recordId, job.assets),
    waitForTabReady(tab.id),
  ]);
  const runJob: AdapterRunJob = {
    recordId: job.recordId,
    platformId: job.platformId,
    payload: job.payload,
    assets,
  };

  let cdpAttached = await attachCdp(tab.id);
  try {
    let outcome = await executePublishAdapter(tab.id, runJob, cdpAttached);
    if (outcome?.stepMessage === "Waiting for platform login…") {
      await detachCdp(tab.id);
      cdpAttached = false;
      const currentTab = await chrome.tabs.get(tab.id).catch(() => null);
      const loggedIn = await waitForPostLoginNavigation(tab.id, currentTab?.url ?? job.composeUrl);
      if (loggedIn) {
        await waitForTabReady(tab.id);
        cdpAttached = await attachCdp(tab.id);
        outcome = await executePublishAdapter(tab.id, runJob, cdpAttached);
      }
    }
    if (outcome?.stepMessage === "Navigating to platform editor…") {
      await waitForTabReady(tab.id);
      outcome = await executePublishAdapter(tab.id, runJob, cdpAttached);
    }
    if (outcome) {
      await reportPublishJob(config, job.recordId, {
        status: outcome.status,
        stepMessage: outcome.stepMessage,
      });
    }
  } finally {
    await detachCdp(tab.id);
  }
}

async function pollStep(): Promise<void> {
  const config = await loadGatewayConfig();
  if (!config) {
    pollingActive = false;
    return;
  }
  const jobs = await fetchPendingJobs(config);
  if (jobs) {
    for (const job of jobs) void dispatchJobToBrowserTab(config, job);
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message?.type) {
    case "knovum-publish-progress":
      if (message.recordId) {
        void loadGatewayConfig().then((cfg) =>
          cfg
            ? reportPublishJob(cfg, message.recordId, {
                status: message.status,
                stepMessage: message.stepMessage,
              })
            : undefined,
        );
      }
      return false;
    case "knovum-cdp-action": {
      const tabId = sender.tab?.id;
      if (typeof tabId !== "number" || !message.action) {
        sendResponse({ ok: false });
        return false;
      }
      return respondAsync(
        runCdpAction(tabId, message.action as CdpBridgeAction).then((ok) => ({ ok })),
        sendResponse,
      );
    }
    case "knovum-publish-pair":
      return respondAsync(
        handlePairRequest(Number(message.port) || DEFAULT_GATEWAY_PORT, String(message.code || "")),
        sendResponse,
      );
    case "knovum-publish-status":
      return respondAsync(handleStatusRequest(), sendResponse);
    case "knovum-publish-disconnect":
      return respondAsync(chrome.storage.local.remove(GATEWAY_STORAGE_KEY).then(() => ({ ok: true })), sendResponse);
    default:
      return false;
  }
});

chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  void loadGatewayConfig().then(async (cfg) => {
    if (cfg && (await sendGatewayHeartbeat(cfg))) ensurePolling();
  });
});

chrome.runtime.onStartup.addListener(ensurePolling);
chrome.runtime.onInstalled.addListener(ensurePolling);
ensurePolling();
