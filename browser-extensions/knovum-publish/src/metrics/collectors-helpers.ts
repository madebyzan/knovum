import { type BrowserDriver, sleep } from "../drivers/driver-contract";

export async function withBackgroundTab<T>(
  driver: BrowserDriver,
  url: string,
  waitMs: number,
  fn: (tabId: string) => Promise<T>,
): Promise<T> {
  const tabId = await driver.createTab(url, { active: false });
  try {
    await sleep(waitMs);
    return await fn(tabId);
  } finally {
    await driver.closeTab(tabId).catch(() => undefined);
  }
}

export function isLoginUrl(url: string): boolean {
  return /(?:login|passport|signin|accounts\.google|\/i\/flow\/login)/iu.test(url);
}

export function waitPageReady(driver: BrowserDriver, tabId: string, readyExpr: string, timeoutMs = 12_000) {
  return driver.waitFor<boolean>(tabId, readyExpr, { timeoutMs, intervalMs: 500 });
}
