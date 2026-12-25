export type CdpBridgeAction =
  | { kind: "insertText"; text: string }
  | { kind: "selectAllDelete" }
  | { kind: "paste" }
  | { kind: "pressKey"; key: "Enter" | "Tab" | "Escape" }
  | { kind: "clickPoint"; x: number; y: number }
  | { kind: "hoverPoint"; x: number; y: number }
  | { kind: "setFileInputFiles"; targetId: string; files: string[] };

const attachedTabs = new Set<number>();
const FOREIGN_EXT_FRAME_RE = /chrome-extension:\/\/ URL of different extension/iu;
let eventListenerRegistered = false;

function isMacPlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/iu.test(navigator.platform || navigator.userAgent);
}

function sendCdpRaw<T = unknown>(tabId: number, method: string, params: Record<string, unknown> = {}): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    chrome.debugger.sendCommand({ tabId }, method, params, (result) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message || `CDP ${method} failed`));
        return;
      }
      resolve(result as T);
    });
  });
}

async function removeForeignExtensionFrames(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: false },
      func: (selfId: string) => {
        const isForeign = (frame: HTMLIFrameElement) =>
          Boolean(frame.src && frame.src.startsWith("chrome-extension://") && !frame.src.includes(selfId));
        document.querySelectorAll("iframe").forEach((frame) => {
          if (isForeign(frame)) frame.remove();
        });
        document.querySelectorAll("*").forEach((el) => {
          if (el.shadowRoot && [...el.shadowRoot.querySelectorAll("iframe")].some(isForeign)) {
            el.remove();
          }
        });
      },
      args: [chrome.runtime.id],
    });
  } catch {
    // Best-effort cleanup when another extension's iframe blocks debugger attachment.
  }
}

function ensureDebuggerListeners(): void {
  if (eventListenerRegistered || !chrome.debugger) return;
  eventListenerRegistered = true;

  chrome.debugger.onEvent.addListener((source, method) => {
    if (method === "Page.javascriptDialogOpening" && typeof source.tabId === "number") {
      void sendCdpRaw(source.tabId, "Page.handleJavaScriptDialog", { accept: true }).catch(() => undefined);
    }
  });

  chrome.debugger.onDetach.addListener((source) => {
    if (typeof source.tabId === "number") attachedTabs.delete(source.tabId);
  });
}

async function attachRaw(tabId: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    chrome.debugger.attach({ tabId }, "1.3", () => {
      const err = chrome.runtime.lastError;
      if (err && !/already attached/iu.test(err.message || "")) {
        reject(new Error(err.message || "CDP attach failed"));
      } else {
        resolve();
      }
    });
  });
}

export async function attachCdp(tabId: number): Promise<boolean> {
  if (!chrome.debugger) return false;
  if (attachedTabs.has(tabId)) return true;
  ensureDebuggerListeners();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await attachRaw(tabId);
      attachedTabs.add(tabId);
      await sendCdpRaw(tabId, "Page.enable").catch(() => undefined);
      await sendCdpRaw(tabId, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (attempt === 0 && FOREIGN_EXT_FRAME_RE.test(msg)) {
        await removeForeignExtensionFrames(tabId);
        continue;
      }
      return false;
    }
  }
  return false;
}

export async function detachCdp(tabId: number): Promise<void> {
  if (!chrome.debugger || !attachedTabs.has(tabId)) return;
  attachedTabs.delete(tabId);
  await new Promise<void>((resolve) => {
    chrome.debugger.detach({ tabId }, () => resolve());
  });
}

async function sendCdp<T = unknown>(tabId: number, method: string, params: Record<string, unknown> = {}): Promise<T> {
  try {
    return await sendCdpRaw<T>(tabId, method, params);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (!FOREIGN_EXT_FRAME_RE.test(msg)) throw error;
    await detachCdp(tabId);
    await removeForeignExtensionFrames(tabId);
    if (!(await attachCdp(tabId))) throw error;
    return sendCdpRaw<T>(tabId, method, params);
  }
}

async function dispatchShortcutKey(tabId: number, key: string, code: string, keyCode: number): Promise<void> {
  const modifiers = isMacPlatform() ? 4 : 2;
  const commands = key === "a" ? ["selectAll"] : key === "v" ? ["paste"] : undefined;
  const base = { modifiers, key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
  await sendCdp(tabId, "Input.dispatchKeyEvent", { type: "rawKeyDown", ...base, ...(commands ? { commands } : {}) });
  await sendCdp(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function dispatchNamedKey(tabId: number, key: "Enter" | "Tab" | "Escape" | "Backspace"): Promise<void> {
  const keyCodes: Record<typeof key, { code: string; vk: number; text?: string }> = {
    Enter: { code: "Enter", vk: 13, text: "\r" },
    Tab: { code: "Tab", vk: 9 },
    Escape: { code: "Escape", vk: 27 },
    Backspace: { code: "Backspace", vk: 8 },
  };
  const spec = keyCodes[key];
  const base = { key, code: spec.code, windowsVirtualKeyCode: spec.vk, nativeVirtualKeyCode: spec.vk };
  await sendCdp(tabId, "Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    ...base,
    ...(spec.text ? { text: spec.text } : {}),
  });
  if (key === "Enter") {
    await sendCdp(tabId, "Input.dispatchKeyEvent", { type: "char", ...base, text: "\r" });
  }
  await sendCdp(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function setFileInputFilesByTarget(tabId: number, targetId: string, files: string[]): Promise<boolean> {
  const selector = `[data-knovum-file-target=${JSON.stringify(targetId)}]`;
  const expr = `(() => {
    const direct = document.querySelector(${JSON.stringify(selector)});
    if (direct) return direct;
    const queue = [document];
    while (queue.length > 0) {
      const root = queue.shift();
      const els = root.querySelectorAll('*');
      for (let i = 0; i < els.length; i += 1) {
        const sr = els[i].shadowRoot;
        if (!sr) continue;
        const found = sr.querySelector(${JSON.stringify(selector)});
        if (found) return found;
        queue.push(sr);
      }
    }
    return null;
  })()`;
  const evalResult = await sendCdp<{ result?: { objectId?: string } }>(tabId, "Runtime.evaluate", {
    expression: expr,
  });
  const objectId = evalResult.result?.objectId;
  if (!objectId) return false;
  await sendCdp(tabId, "DOM.setFileInputFiles", { objectId, files });
  return true;
}

export async function runCdpAction(tabId: number, action: CdpBridgeAction): Promise<boolean> {
  if (!attachedTabs.has(tabId) && !(await attachCdp(tabId))) return false;
  try {
    switch (action.kind) {
      case "insertText":
        await sendCdp(tabId, "Input.insertText", { text: action.text });
        return true;
      case "selectAllDelete":
        await dispatchShortcutKey(tabId, "a", "KeyA", 65);
        await dispatchNamedKey(tabId, "Backspace");
        return true;
      case "paste":
        await dispatchShortcutKey(tabId, "v", "KeyV", 86);
        return true;
      case "pressKey":
        await dispatchNamedKey(tabId, action.key);
        return true;
      case "hoverPoint":
        await sendCdp(tabId, "Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x: action.x,
          y: action.y,
          button: "none",
        });
        return true;
      case "clickPoint":
        await sendCdp(tabId, "Input.dispatchMouseEvent", { type: "mouseMoved", x: action.x, y: action.y, button: "none" });
        await sendCdp(tabId, "Input.dispatchMouseEvent", { type: "mousePressed", x: action.x, y: action.y, button: "left", clickCount: 1 });
        await sendCdp(tabId, "Input.dispatchMouseEvent", { type: "mouseReleased", x: action.x, y: action.y, button: "left", clickCount: 1 });
        return true;
      case "setFileInputFiles":
        return setFileInputFilesByTarget(tabId, action.targetId, action.files);
      default:
        return false;
    }
  } catch {
    return false;
  }
}
