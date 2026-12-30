import os from "node:os";
import path from "node:path";

import { createCdpDriver } from "./cdp-primitives";
import {
  defaultChromeBinary,
  ensureChromeProcess,
  fetchCdpVersion,
  validateLoopbackWsUrl,
} from "./chrome-launcher";
import { type BrowserDriver, type BrowserTabSnapshot, type CdpTransport, sleep } from "./driver-contract";

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface TargetSlot {
  targetId: string;
  sessionId?: string;
}

interface CdpWireMessage {
  id?: number;
  result?: unknown;
  error?: { message?: string };
  method?: string;
  sessionId?: string;
  params?: { targetId?: string };
}

export interface NodeCdpOptions {
  port?: number;
  profileDir?: string;
  chromeBin?: string;
  writeHostClipboard?: (html: string | null, plainText: string) => Promise<boolean>;
  restoreHostClipboard?: () => Promise<void>;
}

/**
 * Direct loopback WebSocket CDP driver.
 * Zero external dependencies (uses Node 22 native `WebSocket` and `fetch`).
 */
export function createNodeCdpDriver(options: NodeCdpOptions = {}): BrowserDriver & { close: () => void } {
  const port = options.port ?? (Number(process.env.KNOVUM_CDP_PORT) || 9333);
  const profileDir =
    options.profileDir ??
    process.env.KNOVUM_CHROME_PROFILE ??
    path.join(os.homedir(), ".knovum", "publish-chrome-profile");
  const chromeBin = options.chromeBin ?? process.env.KNOVUM_CHROME_BIN ?? defaultChromeBinary();

  let ws: WebSocket | null = null;
  let connecting: Promise<void> | null = null;
  let seq = 0;
  let nextTab = 1000;
  const waiting = new Map<number, PendingCall>();
  const tabs = new Map<string, TargetSlot>();
  const byTarget = new Map<string, string>();

  function rejectAllPending(reason: string): void {
    for (const pending of waiting.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
    waiting.clear();
    tabs.clear();
    byTarget.clear();
  }

  function raw<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (!ws || ws.readyState !== 1) return void reject(new Error("Chrome CDP WebSocket is not connected"));
      const id = ++seq;
      const timer = setTimeout(() => {
        if (!waiting.delete(id)) return;
        reject(new Error(`CDP ${method} timed out`));
      }, 120_000);
      if (typeof timer.unref === "function") timer.unref();
      waiting.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      try {
        ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      } catch (err) {
        clearTimeout(timer);
        waiting.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  function settlePendingReply(msg: CdpWireMessage): boolean {
    if (!msg.id) return false;
    const pending = waiting.get(msg.id);
    if (!pending) return false;
    waiting.delete(msg.id);
    clearTimeout(pending.timer);
    if (msg.error) pending.reject(new Error(msg.error.message || "CDP error"));
    else pending.resolve(msg.result);
    return true;
  }

  function handleWireMessage(msg: CdpWireMessage): void {
    if (settlePendingReply(msg)) return;
    if (msg.method === "Page.javascriptDialogOpening" && msg.sessionId) {
      void raw("Page.handleJavaScriptDialog", { accept: true }, msg.sessionId).catch(() => undefined);
      return;
    }
    if (msg.method === "Target.targetDestroyed" && msg.params?.targetId) {
      const tabId = byTarget.get(msg.params.targetId);
      if (tabId) tabs.delete(tabId);
      byTarget.delete(msg.params.targetId);
    }
  }

  async function connect(): Promise<void> {
    if (ws && ws.readyState === 1) return;
    if (connecting) return connecting;
    connecting = (async () => {
      await ensureChromeProcess(chromeBin, profileDir, port);
      const { webSocketDebuggerUrl } = await fetchCdpVersion(port);
      const socket = new WebSocket(validateLoopbackWsUrl(webSocketDebuggerUrl, port));
      await new Promise<void>((resolve, reject) => {
        socket.addEventListener("open", () => resolve(), { once: true });
        socket.addEventListener(
          "error",
          () => reject(new Error(`Failed to connect to Chrome CDP on port ${port}`)),
          {
            once: true,
          },
        );
      });
      ws = socket;
      socket.addEventListener("message", (event) => {
        try {
          handleWireMessage(JSON.parse(String(event.data)) as CdpWireMessage);
        } catch {
          // Ignore malformed CDP wire messages.
        }
      });
      socket.addEventListener("close", () => {
        ws = null;
        rejectAllPending("Chrome CDP connection closed");
      });
      await raw("Target.setDiscoverTargets", { discover: true });
    })().finally(() => {
      connecting = null;
    });
    return connecting;
  }

  async function ensureSession(tabId: string): Promise<string> {
    await connect();
    const slot = tabs.get(tabId);
    if (!slot) throw new Error(`Unknown CDP tab ${tabId}`);
    if (!slot.sessionId) {
      const reply = await raw<{ sessionId: string }>("Target.attachToTarget", {
        targetId: slot.targetId,
        flatten: true,
      });
      slot.sessionId = reply.sessionId;
      await raw("Page.enable", {}, slot.sessionId).catch(() => undefined);
      await raw("Emulation.setFocusEmulationEnabled", { enabled: true }, slot.sessionId).catch(
        () => undefined,
      );
    }
    return slot.sessionId;
  }

  const transport: CdpTransport = {
    isMac: process.platform === "darwin",
    async send<T = unknown>(tabId: string, method: string, params: Record<string, unknown> = {}): Promise<T> {
      return raw<T>(method, params, await ensureSession(tabId));
    },
    async createTab(url: string, tabOpts?: { active?: boolean }): Promise<string> {
      await connect();
      const { targetId } = await raw<{ targetId: string }>("Target.createTarget", {
        url: url || "about:blank",
        background: !(tabOpts?.active ?? true),
      });
      const id = String(nextTab++);
      tabs.set(id, { targetId });
      byTarget.set(targetId, id);
      return id;
    },
    async getTab(tabId: string): Promise<BrowserTabSnapshot | null> {
      await connect();
      const slot = tabs.get(tabId);
      if (!slot) return null;
      const { targetInfo } = await raw<{ targetInfo: { url: string; title: string } }>(
        "Target.getTargetInfo",
        { targetId: slot.targetId },
      );
      return { id: tabId, url: targetInfo.url, title: targetInfo.title };
    },
    async navigate(tabId: string, url: string): Promise<void> {
      await raw("Page.navigate", { url }, await ensureSession(tabId));
    },
    async activateTab(tabId: string): Promise<void> {
      await connect();
      const slot = tabs.get(tabId);
      if (slot) await raw("Target.activateTarget", { targetId: slot.targetId });
    },
    async withFocus<T>(tabId: string, fn: () => Promise<T>): Promise<T> {
      await transport.activateTab(tabId);
      await sleep(750);
      return fn();
    },
    async closeTab(tabId: string): Promise<void> {
      await connect();
      const slot = tabs.get(tabId);
      if (!slot) return;
      await raw("Target.closeTarget", { targetId: slot.targetId }).catch(() => undefined);
      tabs.delete(tabId);
      byTarget.delete(slot.targetId);
    },
    writeHostClipboard: options.writeHostClipboard ?? (async () => false),
    restoreHostClipboard: options.restoreHostClipboard ?? (async () => undefined),
    async detach(tabId: string): Promise<void> {
      const slot = tabs.get(tabId);
      if (!slot?.sessionId) return;
      await raw("Target.detachFromTarget", { sessionId: slot.sessionId }).catch(() => undefined);
      delete slot.sessionId;
    },
  };

  return {
    ...createCdpDriver(transport),
    close() {
      const active = ws;
      ws = null;
      active?.close();
      rejectAllPending("Chrome CDP driver closed");
    },
  };
}
