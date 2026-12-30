import { createCdpDriver } from "./cdp-primitives";
import { type BrowserDriver, type BrowserTabSnapshot, type CdpTransport, sleep } from "./driver-contract";

const FOREIGN_EXT_FRAME_RE = /chrome-extension:\/\/ URL of different extension/iu;
const ANOTHER_DEBUGGER_RE = /another debugger is already attached/iu;
const OWN_DEBUGGER_RE = /debugger is already attached/iu;
const attachedTabs = new Set<number>();
let listenersInstalled = false;

function isMacPlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/iu.test(navigator.userAgent);
}

function sendRaw<T = unknown>(
  tabId: number,
  method: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    chrome.debugger.sendCommand({ tabId }, method, params, (result) => {
      const err = chrome.runtime.lastError;
      if (err) reject(new Error(err.message || `CDP ${method} failed`));
      else resolve(result as T);
    });
  });
}

function ensureDebuggerListeners(): void {
  if (listenersInstalled || !chrome.debugger) return;
  listenersInstalled = true;
  chrome.debugger.onEvent.addListener((source, method) => {
    if (method === "Page.javascriptDialogOpening" && typeof source.tabId === "number") {
      void sendRaw(source.tabId, "Page.handleJavaScriptDialog", { accept: true }).catch(() => undefined);
    }
  });
  chrome.debugger.onDetach.addListener((source) => {
    if (typeof source.tabId === "number") attachedTabs.delete(source.tabId);
  });
}

async function removeForeignExtensionFrames(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: false },
      func: (selfId: string) => {
        const isForeign = (frame: HTMLIFrameElement) =>
          Boolean(frame.src && frame.src.startsWith("chrome-extension://") && !frame.src.includes(selfId));
        const pruneRoot = (root: Document | ShadowRoot) => {
          root.querySelectorAll("iframe").forEach((frame) => {
            if (isForeign(frame)) frame.remove();
          });
        };
        pruneRoot(document);
        for (const el of document.querySelectorAll("*")) {
          if (el.shadowRoot) pruneRoot(el.shadowRoot);
        }
      },
      args: [chrome.runtime.id],
    });
  } catch {
    // Best-effort cleanup when a third-party extension iframe blocks debugger attach.
  }
}

async function attachTab(tabId: number): Promise<void> {
  if (attachedTabs.has(tabId)) return;
  ensureDebuggerListeners();
  await new Promise<void>((resolve, reject) => {
    chrome.debugger.attach({ tabId }, "1.3", () => {
      const err = chrome.runtime.lastError;
      if (!err) {
        resolve();
        return;
      }
      const message = err.message || "";
      if (ANOTHER_DEBUGGER_RE.test(message)) {
        reject(
          new Error(
            `Cannot attach debugger to tab ${tabId}: DevTools or another debugger is already attached. Close DevTools on that tab and retry.`,
          ),
        );
        return;
      }
      if (OWN_DEBUGGER_RE.test(message)) {
        resolve();
        return;
      }
      reject(new Error(message || "CDP attach failed"));
    });
  });
  attachedTabs.add(tabId);
  await sendRaw(tabId, "Page.enable").catch(() => undefined);
  await sendRaw(tabId, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
}

async function detachTab(tabId: number): Promise<void> {
  if (!attachedTabs.has(tabId)) return;
  attachedTabs.delete(tabId);
  await new Promise<void>((resolve) => {
    chrome.debugger.detach({ tabId }, () => resolve());
  });
}

export interface ExtensionClipboardHooks {
  writeHostClipboard: (html: string | null, plainText: string) => Promise<boolean>;
  restoreHostClipboard: () => Promise<void>;
}

const NOOP_CLIPBOARD_HOOKS: ExtensionClipboardHooks = {
  writeHostClipboard: async () => false,
  restoreHostClipboard: async () => undefined,
};

export function createExtensionCdpDriver(
  clipboard: ExtensionClipboardHooks = NOOP_CLIPBOARD_HOOKS,
): BrowserDriver {
  const transport: CdpTransport = {
    isMac: isMacPlatform(),
    async send<T = unknown>(
      tabIdStr: string,
      method: string,
      params: Record<string, unknown> = {},
    ): Promise<T> {
      const tabId = Number(tabIdStr);
      try {
        await attachTab(tabId);
        return await sendRaw<T>(tabId, method, params);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (!FOREIGN_EXT_FRAME_RE.test(msg)) throw error;
        await detachTab(tabId);
        await removeForeignExtensionFrames(tabId);
        await sleep(400);
        await attachTab(tabId);
        return sendRaw<T>(tabId, method, params);
      }
    },
    async createTab(url: string, opts?: { active?: boolean }): Promise<string> {
      const tab = await chrome.tabs.create({ url, active: opts?.active ?? true });
      if (typeof tab.id !== "number") throw new Error("Failed to create browser tab");
      return String(tab.id);
    },
    async getTab(tabIdStr: string): Promise<BrowserTabSnapshot | null> {
      const tab = await chrome.tabs.get(Number(tabIdStr)).catch(() => null);
      if (!tab || typeof tab.id !== "number") return null;
      return { id: String(tab.id), url: tab.url ?? "", title: tab.title ?? "" };
    },
    async navigate(tabIdStr: string, url: string): Promise<void> {
      await chrome.tabs.update(Number(tabIdStr), { url });
    },
    async activateTab(tabIdStr: string): Promise<void> {
      const tab = await chrome.tabs.update(Number(tabIdStr), { active: true });
      if (typeof tab?.windowId === "number") {
        await chrome.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
      }
    },
    async withFocus<T>(tabIdStr: string, fn: () => Promise<T>): Promise<T> {
      const tabId = Number(tabIdStr);
      const tab = await chrome.tabs.get(tabId);
      const [prev] = await chrome.tabs.query({
        active: true,
        ...(typeof tab.windowId === "number" ? { windowId: tab.windowId } : {}),
      });
      await chrome.tabs.update(tabId, { active: true });
      await sleep(750);
      try {
        return await fn();
      } finally {
        if (prev?.id && prev.id !== tabId) {
          await chrome.tabs.update(prev.id, { active: true }).catch(() => undefined);
        }
      }
    },
    async closeTab(tabIdStr: string): Promise<void> {
      const tabId = Number(tabIdStr);
      await detachTab(tabId);
      await chrome.tabs.remove(tabId).catch(() => undefined);
    },
    writeHostClipboard: clipboard.writeHostClipboard,
    restoreHostClipboard: clipboard.restoreHostClipboard,
    detach: (tabIdStr) => detachTab(Number(tabIdStr)),
  };

  return createCdpDriver(transport);
}
