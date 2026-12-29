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
  return /(?:login|passport|signin|authwall|accounts\.google|\/i\/flow\/login)/iu.test(url);
}

export function waitPageReady(driver: BrowserDriver, tabId: string, readyExpr: string, timeoutMs = 12_000) {
  return driver.waitFor<boolean>(tabId, readyExpr, { timeoutMs, intervalMs: 500 });
}

export interface CreatorFetchOptions {
  readonly pageUrl: string;
  readonly apiUrl: string;
  readonly waitMs?: number;
  readonly method?: "GET" | "POST";
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

export async function fetchJsonInCreatorTab<T>(
  driver: BrowserDriver,
  opts: CreatorFetchOptions,
): Promise<{ readonly status: "ok"; readonly data: T | null } | { readonly status: "not_logged_in" }> {
  return withBackgroundTab(driver, opts.pageUrl, opts.waitMs ?? 2_500, async (tabId) => {
    const info = await driver.getTab(tabId);
    if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
    const init: Record<string, unknown> = {
      credentials: "include",
      ...(opts.method ? { method: opts.method } : {}),
      ...(opts.headers ? { headers: opts.headers } : {}),
      ...(opts.body !== undefined ? { body: opts.body } : {}),
    };
    const data = await driver.evaluate<T | null>(
      tabId,
      `fetch(${JSON.stringify(opts.apiUrl)}, ${JSON.stringify(init)})
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)`,
    );
    return { status: "ok", data };
  });
}
