export type CdpBridgeAction =
  | { kind: "insertText"; text: string }
  | { kind: "selectAllDelete" }
  | { kind: "paste" }
  | { kind: "pressKey"; key: "Enter" | "Tab" | "Escape" }
  | { kind: "clickPoint"; x: number; y: number };

const attachedTabs = new Set<number>();
let eventListenerRegistered = false;

function isMacPlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/iu.test(navigator.platform || navigator.userAgent);
}

function sendCdp<T = unknown>(tabId: number, method: string, params: Record<string, unknown> = {}): Promise<T> {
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

function ensureDebuggerListeners(): void {
  if (eventListenerRegistered || !chrome.debugger) return;
  eventListenerRegistered = true;

  chrome.debugger.onEvent.addListener((source, method) => {
    // Auto-dismiss "Leave site?" / beforeunload dialogs so publishing never stalls.
    if (method === "Page.javascriptDialogOpening" && typeof source.tabId === "number") {
      void sendCdp(source.tabId, "Page.handleJavaScriptDialog", { accept: true }).catch(() => undefined);
    }
  });

  chrome.debugger.onDetach.addListener((source) => {
    if (typeof source.tabId === "number") {
      attachedTabs.delete(source.tabId);
    }
  });
}

export async function attachCdp(tabId: number): Promise<boolean> {
  if (!chrome.debugger) return false;
  if (attachedTabs.has(tabId)) return true;
  ensureDebuggerListeners();
  try {
    await new Promise<void>((resolve, reject) => {
      chrome.debugger.attach({ tabId }, "1.3", () => {
        const err = chrome.runtime.lastError;
        if (err) reject(new Error(err.message || "CDP attach failed"));
        else resolve();
      });
    });
    attachedTabs.add(tabId);
    await sendCdp(tabId, "Page.enable").catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

export async function detachCdp(tabId: number): Promise<void> {
  if (!chrome.debugger || !attachedTabs.has(tabId)) return;
  attachedTabs.delete(tabId);
  await new Promise<void>((resolve) => {
    chrome.debugger.detach({ tabId }, () => resolve());
  });
}

async function dispatchShortcutKey(tabId: number, key: string, code: string, keyCode: number): Promise<void> {
  // CDP modifier bitmask: Alt=1, Control=2, Meta=4, Shift=8.
  const modifiers = isMacPlatform() ? 4 : 2;
  const commands = key === "a" ? ["selectAll"] : key === "v" ? ["paste"] : undefined;
  await sendCdp(tabId, "Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    modifiers,
    key,
    code,
    windowsVirtualKeyCode: keyCode,
    nativeVirtualKeyCode: keyCode,
    ...(commands ? { commands } : {}),
  });
  await sendCdp(tabId, "Input.dispatchKeyEvent", {
    type: "keyUp",
    modifiers,
    key,
    code,
    windowsVirtualKeyCode: keyCode,
    nativeVirtualKeyCode: keyCode,
  });
}

async function dispatchNamedKey(tabId: number, key: "Enter" | "Tab" | "Escape" | "Backspace"): Promise<void> {
  const keyCodes: Record<typeof key, { code: string; vk: number; text?: string }> = {
    Enter: { code: "Enter", vk: 13, text: "\r" },
    Tab: { code: "Tab", vk: 9 },
    Escape: { code: "Escape", vk: 27 },
    Backspace: { code: "Backspace", vk: 8 },
  };
  const spec = keyCodes[key];
  await sendCdp(tabId, "Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    key,
    code: spec.code,
    windowsVirtualKeyCode: spec.vk,
    nativeVirtualKeyCode: spec.vk,
    ...(spec.text ? { text: spec.text } : {}),
  });
  await sendCdp(tabId, "Input.dispatchKeyEvent", {
    type: "keyUp",
    key,
    code: spec.code,
    windowsVirtualKeyCode: spec.vk,
    nativeVirtualKeyCode: spec.vk,
  });
}

export async function runCdpAction(tabId: number, action: CdpBridgeAction): Promise<boolean> {
  if (!attachedTabs.has(tabId)) {
    const ok = await attachCdp(tabId);
    if (!ok) return false;
  }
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
      case "clickPoint":
        await sendCdp(tabId, "Input.dispatchMouseEvent", {
          type: "mousePressed",
          x: action.x,
          y: action.y,
          button: "left",
          clickCount: 1,
        });
        await sendCdp(tabId, "Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x: action.x,
          y: action.y,
          button: "left",
          clickCount: 1,
        });
        return true;
      default:
        return false;
    }
  } catch {
    return false;
  }
}
