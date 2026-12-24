import type { AdapterRunJob, AdapterStatus } from "./adapters/adapter-contract";
import { sleep } from "./adapters/dom-primitives";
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

const ALARM_NAME = "knovum-publish-keepalive";
let pollingActive = false;

function isHttpTab(tab?: chrome.tabs.Tab): boolean {
  return Boolean(tab?.url && (tab.url.startsWith("http://") || tab.url.startsWith("https://")));
}

async function waitForTabComplete(tabId: number, timeoutMs = 25_000): Promise<void> {
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (updatedId: number, info: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      if (updatedId === tabId && info.status === "complete" && isHttpTab(tab)) finish();
    };
    chrome.tabs.onUpdated.addListener(listener);
    const timer = setTimeout(finish, timeoutMs);
    chrome.tabs.get(tabId, (tab) => {
      if (tab?.status === "complete" && isHttpTab(tab)) finish();
    });
  });
  // Allow SPA frameworks (React/Vue/Next.js) to hydrate compose modals before probing DOM.
  await sleep(1_200);
}

async function executePublishAdapter(
  tabId: number,
  runJob: AdapterRunJob,
): Promise<{ status: AdapterStatus; stepMessage: string } | undefined> {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["adapter-runner.js"] });
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: (serializedJob: AdapterRunJob) => {
      const fn = globalThis.knovumRunPublishAdapter;
      if (!fn) {
        return {
          status: "failed" as const,
          filledFields: [],
          missingFields: [],
          stepMessage: "Adapter runtime failed to initialize",
        };
      }
      return fn(serializedJob, (status, stepMessage) => {
        chrome.runtime.sendMessage({
          type: "knovum-publish-progress",
          recordId: serializedJob.recordId,
          status,
          stepMessage,
        });
      });
    },
    args: [runJob],
  });
  return results[0]?.result as { status: AdapterStatus; stepMessage: string } | undefined;
}

async function dispatchJobToBrowserTab(config: StoredGatewayConfig, job: PendingGatewayJob): Promise<void> {
  await reportPublishJob(config, job.recordId, {
    status: "opening_browser",
    stepMessage: "Opening platform tab in your browser…",
  });
  const tab = await chrome.tabs.create({ url: job.composeUrl, active: true });
  if (!tab.id) {
    await reportPublishJob(config, job.recordId, {
      status: "failed",
      errorMessage: "Failed to open browser tab",
    });
    return;
  }
  const assets = await fetchJobAssetBlobs(config, job.recordId, job.assets);
  await waitForTabComplete(tab.id);

  const runJob: AdapterRunJob = {
    recordId: job.recordId,
    platformId: job.platformId,
    payload: job.payload,
    assets,
  };
  let outcome = await executePublishAdapter(tab.id, runJob);
  if (outcome?.stepMessage === "Navigating to platform editor…") {
    await waitForTabComplete(tab.id);
    outcome = await executePublishAdapter(tab.id, runJob);
  }
  if (outcome) {
    await reportPublishJob(config, job.recordId, {
      status: outcome.status,
      stepMessage: outcome.stepMessage,
    });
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
    await sleep(4_000);
  }
  void pollStep();
}

function ensurePolling(): void {
  if (pollingActive) return;
  pollingActive = true;
  void pollStep();
}

async function readPairError(res: Response): Promise<string> {
  const err = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  };
  const code = err.error?.code;
  const message = err.error?.message;
  if (code && message) return `${message} (${code})`;
  return message || code || `HTTP ${res.status}`;
}

async function handlePairRequest(
  port: number,
  code: string,
): Promise<{ ok: boolean; clientName?: string; error?: string }> {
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

async function forwardProgressMessage(
  recordId: string,
  status: AdapterStatus,
  stepMessage?: string,
): Promise<void> {
  const config = await loadGatewayConfig();
  if (config) {
    await reportPublishJob(config, recordId, { status, stepMessage });
  }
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
    case "knovum-publish-progress":
      if (message.recordId)
        void forwardProgressMessage(message.recordId, message.status, message.stepMessage);
      return false;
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
  void (async () => {
    const config = await loadGatewayConfig();
    if (config && (await sendGatewayHeartbeat(config))) ensurePolling();
  })();
});

chrome.runtime.onStartup.addListener(ensurePolling);
chrome.runtime.onInstalled.addListener(ensurePolling);
ensurePolling();
