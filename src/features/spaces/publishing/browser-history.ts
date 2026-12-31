export interface BrowserHistoryState {
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
}

interface TabHistoryStack {
  entries: string[];
  index: number;
}

const MAX_HISTORY_ENTRIES = 100;
const stacks = new Map<string, TabHistoryStack>();

function toState(stack: TabHistoryStack | undefined): BrowserHistoryState {
  if (!stack || stack.entries.length === 0) {
    return { canGoBack: false, canGoForward: false };
  }
  return {
    canGoBack: stack.index > 0,
    canGoForward: stack.index < stack.entries.length - 1,
  };
}

export function getBrowserHistoryState(tabId: string): BrowserHistoryState {
  return toState(stacks.get(tabId));
}

export function recordBrowserNavigation(tabId: string, rawUrl: string): BrowserHistoryState {
  const url = rawUrl.trim();
  if (!url) return getBrowserHistoryState(tabId);
  const stack = stacks.get(tabId);
  if (!stack) {
    const created: TabHistoryStack = { entries: [url], index: 0 };
    stacks.set(tabId, created);
    return toState(created);
  }
  if (stack.entries[stack.index] === url) return toState(stack);
  if (stack.index > 0 && stack.entries[stack.index - 1] === url) {
    stack.index -= 1;
    return toState(stack);
  }
  if (stack.index + 1 < stack.entries.length && stack.entries[stack.index + 1] === url) {
    stack.index += 1;
    return toState(stack);
  }
  const nextEntries = stack.entries.slice(0, stack.index + 1);
  nextEntries.push(url);
  if (nextEntries.length > MAX_HISTORY_ENTRIES) {
    nextEntries.splice(0, nextEntries.length - MAX_HISTORY_ENTRIES);
  }
  stack.entries = nextEntries;
  stack.index = nextEntries.length - 1;
  return toState(stack);
}

export function stepBrowserHistory(tabId: string, direction: "back" | "forward"): BrowserHistoryState {
  const stack = stacks.get(tabId);
  if (!stack) return { canGoBack: false, canGoForward: false };
  if (direction === "back" && stack.index > 0) stack.index -= 1;
  if (direction === "forward" && stack.index < stack.entries.length - 1) stack.index += 1;
  return toState(stack);
}

export function clearBrowserHistory(tabId: string): void {
  stacks.delete(tabId);
}
