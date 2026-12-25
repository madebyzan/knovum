import type { AdapterRunJob, AdapterStatus } from "./adapters/adapter-contract";

export interface AdapterExecutionOutcome {
  status: AdapterStatus;
  missingFields?: string[];
  stepMessage: string;
}

function isHttpTab(tab?: chrome.tabs.Tab): boolean {
  return Boolean(tab?.url && (tab.url.startsWith("http://") || tab.url.startsWith("https://")));
}

/** Resolves as soon as the page is interactive/complete instead of blocking 25s + 1.2s on third-party assets. */
export async function waitForTabReady(tabId: number, timeoutMs = 10_000): Promise<void> {
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearInterval(prober);
      clearTimeout(timer);
      resolve();
    };
    const checkDomInteractive = () => {
      chrome.tabs.get(tabId, (tab) => {
        if (chrome.runtime.lastError || !isHttpTab(tab)) return;
        if (tab.status === "complete") {
          finish();
          return;
        }
        void chrome.scripting
          .executeScript({ target: { tabId }, func: () => document.readyState })
          .then((res) => {
            const state = res[0]?.result;
            if (state === "interactive" || state === "complete") finish();
          })
          .catch(() => undefined);
      });
    };
    const listener = (updatedId: number, info: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      if (updatedId === tabId && info.status === "complete" && isHttpTab(tab)) finish();
    };
    chrome.tabs.onUpdated.addListener(listener);
    const prober = setInterval(checkDomInteractive, 180);
    const timer = setTimeout(finish, timeoutMs);
    checkDomInteractive();
  });
}

export async function waitForPostLoginNavigation(
  tabId: number,
  loginUrl: string,
  timeoutMs = 180_000,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      clearTimeout(timer);
      resolve(ok);
    };
    const onUpdated = (updatedId: number, info: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      if (updatedId !== tabId || info.status !== "complete" || !isHttpTab(tab)) return;
      if (tab.url && tab.url !== loginUrl) finish(true);
    };
    const onRemoved = (removedId: number) => {
      if (removedId === tabId) finish(false);
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    const timer = setTimeout(() => finish(false), timeoutMs);
  });
}

async function installIsolatedRelay(tabId: number, recordId?: string): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: (activeRecordId: string) => {
      const marker = "__knovumRelayInstalled";
      if ((window as unknown as Record<string, boolean>)[marker]) return;
      (window as unknown as Record<string, boolean>)[marker] = true;
      window.addEventListener("message", (event: MessageEvent) => {
        if (event.source !== window || !event.data || typeof event.data !== "object") return;
        const msg = event.data as Record<string, unknown>;
        if (msg.type === "knovum-main-progress") {
          chrome.runtime.sendMessage({
            type: "knovum-publish-progress",
            recordId: msg.recordId || activeRecordId,
            status: msg.status,
            stepMessage: msg.stepMessage,
          });
        } else if (msg.type === "knovum-cdp-request" && typeof msg.reqId === "string") {
          chrome.runtime.sendMessage(
            { type: "knovum-cdp-action", action: msg.action },
            (resp: { ok?: boolean } | undefined) => {
              window.postMessage(
                { type: "knovum-cdp-response", reqId: msg.reqId, ok: Boolean(resp?.ok) },
                "*",
              );
            },
          );
        }
      });
    },
    args: [recordId ?? ""],
  });
}

export async function executePublishAdapter(
  tabId: number,
  runJob: AdapterRunJob,
  cdpAttached: boolean,
): Promise<AdapterExecutionOutcome | undefined> {
  await installIsolatedRelay(tabId, runJob.recordId);
  await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", files: ["adapter-runner.js"] });
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: (serializedJob: AdapterRunJob, enableCdp: boolean) => {
      globalThis.__knovumExtensionManagedLogin = true;
      if (enableCdp) {
        let reqSeq = 0;
        globalThis.__knovumCdpCall = (action) =>
          new Promise<boolean>((resolve) => {
            const reqId = `cdp-${Date.now()}-${++reqSeq}`;
            const timer = setTimeout(() => {
              window.removeEventListener("message", onReply);
              resolve(false);
            }, 5_000);
            const onReply = (event: MessageEvent) => {
              if (event.source !== window || !event.data) return;
              const data = event.data as { type?: string; reqId?: string; ok?: boolean };
              if (data.type !== "knovum-cdp-response" || data.reqId !== reqId) return;
              clearTimeout(timer);
              window.removeEventListener("message", onReply);
              resolve(Boolean(data.ok));
            };
            window.addEventListener("message", onReply);
            window.postMessage({ type: "knovum-cdp-request", reqId, action }, "*");
          });
      } else {
        globalThis.__knovumCdpCall = undefined;
      }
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
        window.postMessage(
          { type: "knovum-main-progress", recordId: serializedJob.recordId, status, stepMessage },
          "*",
        );
      });
    },
    args: [runJob, cdpAttached],
  });
  return results[0]?.result as AdapterExecutionOutcome | undefined;
}
