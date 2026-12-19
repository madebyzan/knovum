/**
 * Fault-tolerant facade over `globalThis.localStorage` for disposable browser-scoped state.
 * Restricted WebViews, quota exhaustion, or private browsing modes never throw to callers.
 */
export function readStorageItem(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStorageItem(key: string, value: string): boolean {
  try {
    globalThis.localStorage?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStorageItem(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // Ignore restricted WebView or storage-access failures when clearing disposable state.
  }
}
