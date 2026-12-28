import {
  type BrowserDriver,
  type CdpTransport,
  type EditCommand,
  type NamedKey,
  pollUntil,
  runSequential,
  sleep,
} from "./driver-contract";

const CDP_MOD_CTRL = 2;
const CDP_MOD_META = 4;

const NAMED_KEY_SPECS: Record<NamedKey, { code: string; vk: number; text?: string }> = {
  Enter: { code: "Enter", vk: 13, text: "\r" },
  Tab: { code: "Tab", vk: 9 },
  Escape: { code: "Escape", vk: 27 },
  Backspace: { code: "Backspace", vk: 8 },
};

interface EvalReply<T> {
  result?: { value?: T; objectId?: string; description?: string };
  exceptionDetails?: { text?: string; exception?: { description?: string } };
}

/**
 * Single-source CDP primitive layer shared by both MV3 Extension (`chrome.debugger`)
 * and Managed Chrome CDP (`WebSocket`). Every interaction runs controller-side with `isTrusted: true`.
 */
export function createCdpDriver(transport: CdpTransport): BrowserDriver {
  async function evaluate<T = unknown>(
    tabId: string,
    expression: string,
    opts?: { userGesture?: boolean },
  ): Promise<T> {
    const reply = await transport.send<EvalReply<T>>(tabId, "Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: opts?.userGesture ?? true,
    });
    if (reply.exceptionDetails) {
      throw new Error(
        reply.exceptionDetails.exception?.description ||
          reply.exceptionDetails.text ||
          "CDP evaluation failed",
      );
    }
    return reply.result?.value as T;
  }

  function waitFor<T = unknown>(
    tabId: string,
    expression: string,
    opts?: { timeoutMs?: number; intervalMs?: number },
  ): Promise<T | null> {
    return pollUntil<T>(
      async () => {
        try {
          const value = await evaluate<T>(tabId, expression, { userGesture: false });
          return value || null;
        } catch {
          return null;
        }
      },
      { timeoutMs: opts?.timeoutMs ?? 20_000, intervalMs: opts?.intervalMs ?? 500 },
    );
  }

  async function setFiles(tabId: string, elemExpr: string, localPaths: readonly string[]): Promise<void> {
    if (localPaths.length === 0) return;
    const reply = await transport.send<EvalReply<unknown>>(tabId, "Runtime.evaluate", {
      expression: elemExpr,
    });
    const objectId = reply.result?.objectId;
    if (!objectId) {
      throw new Error(`File input element not found for expression: ${elemExpr.slice(0, 80)}`);
    }
    await transport.send(tabId, "DOM.setFileInputFiles", {
      objectId,
      files: [...localPaths],
    });
  }

  async function insertText(tabId: string, text: string): Promise<void> {
    if (!text) return;
    await transport.send(tabId, "Input.insertText", { text });
  }

  async function pressKey(tabId: string, key: NamedKey, modifiers = 0): Promise<void> {
    const spec = NAMED_KEY_SPECS[key];
    const base = {
      key,
      code: spec.code,
      modifiers,
      windowsVirtualKeyCode: spec.vk,
      nativeVirtualKeyCode: spec.vk,
    };
    await transport.send(tabId, "Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      ...base,
      ...(spec.text ? { text: spec.text } : {}),
    });
    if (key === "Enter") {
      await transport.send(tabId, "Input.dispatchKeyEvent", { type: "char", ...base, text: "\r" });
    }
    await transport.send(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
  }

  function typeLines(tabId: string, text: string, opts?: { delayMs?: number }): Promise<void> {
    const delayMs = opts?.delayMs ?? 45;
    const lines = text.replace(/\r\n/gu, "\n").split("\n");
    return runSequential(lines, async (line, index) => {
      if (line) await insertText(tabId, line);
      if (index < lines.length - 1) await pressKey(tabId, "Enter");
      if (delayMs > 0) await sleep(delayMs);
    });
  }

  function typeDigits(tabId: string, digits: string): Promise<void> {
    const chars = [...digits].filter((ch) => ch >= "0" && ch <= "9");
    return runSequential(chars, async (ch) => {
      const vk = 48 + Number(ch);
      const base = { key: ch, code: `Digit${ch}`, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
      await transport.send(tabId, "Input.dispatchKeyEvent", { type: "keyDown", ...base, text: ch });
      await transport.send(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
      await sleep(110);
    });
  }

  async function dispatchEditCommand(tabId: string, command: EditCommand): Promise<void> {
    if (command === "delete") {
      await pressKey(tabId, "Backspace");
      return;
    }
    const modifiers = transport.isMac ? CDP_MOD_META : CDP_MOD_CTRL;
    const key = command === "selectAll" ? "a" : "v";
    const code = command === "selectAll" ? "KeyA" : "KeyV";
    const vk = command === "selectAll" ? 65 : 86;
    const base = { modifiers, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
    await transport.send(tabId, "Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      ...base,
      commands: [command],
    });
    await transport.send(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
  }

  async function rectOf(tabId: string, elemExpr: string): Promise<{ x: number; y: number } | null> {
    return evaluate<{ x: number; y: number } | null>(
      tabId,
      `(() => {
        const el = ${elemExpr};
        if (!el) return null;
        if (typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "center" });
        const r = el.getBoundingClientRect();
        if (!r || r.width <= 0 || r.height <= 0) return null;
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      })()`,
      { userGesture: false },
    );
  }

  async function hover(tabId: string, elemExpr: string): Promise<boolean> {
    const pt = await rectOf(tabId, elemExpr);
    if (!pt) return false;
    await transport.send(tabId, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: pt.x,
      y: pt.y,
      button: "none",
    });
    return true;
  }

  async function click(tabId: string, elemExpr: string): Promise<boolean> {
    const pt = await rectOf(tabId, elemExpr);
    if (!pt) return false;
    await transport.send(tabId, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: pt.x,
      y: pt.y,
      button: "none",
    });
    await transport.send(tabId, "Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: pt.x,
      y: pt.y,
      button: "left",
      clickCount: 1,
    });
    await transport.send(tabId, "Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: pt.x,
      y: pt.y,
      button: "left",
      clickCount: 1,
    });
    return true;
  }

  function fireMouseSeq(tabId: string, elemExpr: string): Promise<boolean> {
    return evaluate<boolean>(
      tabId,
      `(() => {
        const el = ${elemExpr};
        if (!el) return false;
        for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
          el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
        }
        return true;
      })()`,
    );
  }

  async function captureScreenshot(tabId: string): Promise<string | null> {
    try {
      const res = await transport.send<{ data?: string }>(tabId, "Page.captureScreenshot", {
        format: "jpeg",
        quality: 68,
      });
      return res.data ?? null;
    } catch {
      return null;
    }
  }

  return {
    createTab: (url, opts) => transport.createTab(url, opts),
    getTab: (tabId) => transport.getTab(tabId),
    navigate: (tabId, url) => transport.navigate(tabId, url),
    activateTab: (tabId) => transport.activateTab(tabId),
    withFocus: (tabId, fn) => transport.withFocus(tabId, fn),
    closeTab: (tabId) => transport.closeTab(tabId),
    evaluate,
    waitFor,
    setFiles,
    insertText,
    typeLines,
    pressKey,
    typeDigits,
    dispatchEditCommand,
    click,
    hover,
    fireMouseSeq,
    writeHostClipboard: (html, plainText) => transport.writeHostClipboard(html, plainText),
    restoreHostClipboard: () => transport.restoreHostClipboard(),
    captureScreenshot,
    detach: (tabId) => transport.detach(tabId),
  };
}
