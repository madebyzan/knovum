export type NamedKey = "Enter" | "Tab" | "Escape" | "Backspace";
export type EditCommand = "selectAll" | "paste" | "delete";

export interface BrowserTabInfo {
  readonly id: string;
  readonly url: string;
  readonly title: string;
}

export interface BrowserDriver {
  createTab(url: string, opts?: { active?: boolean }): Promise<string>;
  getTab(tabId: string): Promise<BrowserTabInfo | null>;
  navigate(tabId: string, url: string): Promise<void>;
  activateTab(tabId: string): Promise<void>;
  withFocus<T>(tabId: string, fn: () => Promise<T>): Promise<T>;
  closeTab(tabId: string): Promise<void>;

  evaluate<T = unknown>(
    tabId: string,
    expression: string,
    opts?: { userGesture?: boolean; timeoutMs?: number },
  ): Promise<T>;
  waitFor<T = unknown>(
    tabId: string,
    expression: string,
    opts?: { timeoutMs?: number; intervalMs?: number },
  ): Promise<T | null>;

  setFiles(tabId: string, elemExpr: string, localPaths: readonly string[]): Promise<void>;
  insertText(tabId: string, text: string): Promise<void>;
  typeLines(tabId: string, text: string, opts?: { delayMs?: number }): Promise<void>;
  pressKey(tabId: string, key: NamedKey, modifiers?: number): Promise<void>;
  typeDigits(tabId: string, digits: string): Promise<void>;
  dispatchEditCommand(tabId: string, command: EditCommand): Promise<void>;

  click(tabId: string, elemExpr: string): Promise<boolean>;
  hover(tabId: string, elemExpr: string): Promise<boolean>;
  fireMouseSeq(tabId: string, elemExpr: string): Promise<boolean>;

  writeHostClipboard(html: string | null, plainText: string): Promise<boolean>;
  restoreHostClipboard(): Promise<void>;

  captureScreenshot(tabId: string): Promise<string | null>;
  detach(tabId: string): Promise<void>;
}

export interface CdpTransport {
  readonly isMac: boolean;
  send<T = unknown>(tabId: string, method: string, params?: Record<string, unknown>): Promise<T>;
  createTab(url: string, opts?: { active?: boolean }): Promise<string>;
  getTab(tabId: string): Promise<BrowserTabInfo | null>;
  navigate(tabId: string, url: string): Promise<void>;
  activateTab(tabId: string): Promise<void>;
  withFocus<T>(tabId: string, fn: () => Promise<T>): Promise<T>;
  closeTab(tabId: string): Promise<void>;
  writeHostClipboard(html: string | null, plainText: string): Promise<boolean>;
  restoreHostClipboard(): Promise<void>;
  detach(tabId: string): Promise<void>;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function runSequential<T>(
  items: readonly T[],
  fn: (item: T, index: number) => Promise<void>,
): Promise<void> {
  return items.reduce<Promise<void>>(
    (chain, item, index) => chain.then(() => fn(item, index)),
    Promise.resolve(),
  );
}

export async function pollUntil<T>(
  fn: () => Promise<T | null | undefined>,
  opts: { timeoutMs: number; intervalMs: number },
): Promise<T | null> {
  const deadline = Date.now() + opts.timeoutMs;
  const tick = async (): Promise<T | null> => {
    const value = await fn();
    if (value !== null && value !== undefined) return value;
    if (Date.now() >= deadline) return null;
    await sleep(opts.intervalMs);
    return tick();
  };
  return tick();
}

export async function repeatUntil(
  maxAttempts: number,
  fn: (attempt: number) => Promise<boolean>,
): Promise<boolean> {
  const step = async (attempt: number): Promise<boolean> => {
    if (attempt >= maxAttempts) return false;
    if (await fn(attempt)) return true;
    return step(attempt + 1);
  };
  return step(0);
}
