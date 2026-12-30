import { type BrowserDriver, runSequential, sleep } from "../drivers/driver-contract";
import { extractPlatformPostId, matchTargetsToPosts } from "./matching";
import type {
  CollectedRecordMetrics,
  CreatorPost,
  MetricsSyncTarget,
  PlatformMetricsCollection,
} from "./metrics-contract";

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

export type OwnPostsFetchOutcome =
  | { readonly status: "ok"; readonly posts: readonly CreatorPost[] }
  | { readonly status: "not_logged_in" };

export type DirectTargetFetchOutcome =
  | { readonly status: "ok"; readonly item: CollectedRecordMetrics | null }
  | { readonly status: "not_logged_in" };

export async function collectWithOwnDiscovery(params: {
  platformId: string;
  targets: readonly MetricsSyncTarget[];
  fetchOwnPosts: () => Promise<OwnPostsFetchOutcome>;
  fetchDirectTarget: (target: MetricsSyncTarget) => Promise<DirectTargetFetchOutcome>;
  maxDirect?: number;
}): Promise<PlatformMetricsCollection> {
  const { platformId, targets, fetchOwnPosts, fetchDirectTarget, maxDirect = 12 } = params;
  if (targets.length === 0) return { status: "ok", items: [] };

  const items: CollectedRecordMetrics[] = [];
  const matchedIds = new Set<string>();
  let notLoggedIn = false;

  if (targets.some((t) => !extractPlatformPostId(platformId, t.externalUrl))) {
    const own = await fetchOwnPosts();
    if (own.status === "not_logged_in") {
      notLoggedIn = true;
    } else {
      for (const hit of matchTargetsToPosts(platformId, targets, own.posts)) {
        matchedIds.add(hit.recordId);
        items.push(hit);
      }
    }
  }

  const remaining = targets
    .filter((t) => !matchedIds.has(t.recordId) && Boolean(extractPlatformPostId(platformId, t.externalUrl)))
    .slice(0, maxDirect);
  await runSequential(remaining, async (target) => {
    const res = await fetchDirectTarget(target);
    if (res.status === "not_logged_in") notLoggedIn = true;
    else if (res.item) items.push(res.item);
  });

  if (notLoggedIn && items.length === 0) return { status: "not_logged_in" };
  return { status: "ok", items };
}
