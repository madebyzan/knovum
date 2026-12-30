import type { BrowserDriver } from "../../drivers/driver-contract";
import {
  collectWithOwnDiscovery,
  type DirectTargetFetchOutcome,
  isLoginUrl,
  type OwnPostsFetchOutcome,
  waitPageReady,
  withBackgroundTab,
} from "../collector-primitives";
import { extractPlatformPostId, parseMetricNumber } from "../matching";
import type {
  CreatorPost,
  MetricsSyncTarget,
  PlatformMetricsCollection,
  PlatformMetricsCollector,
} from "../metrics-contract";

const IG_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const IG_LOGIN_DOM_EXPR = `!!document.querySelector('input[name="username"], input[name="email"], input[type="password"]')`;

function decodeInstagramShortcodeToPk(shortcode: string): string | null {
  let id = 0n;
  for (const ch of shortcode) {
    const idx = IG_ALPHABET.indexOf(ch);
    if (idx < 0) return null;
    id = id * 64n + BigInt(idx);
  }
  return id.toString();
}

async function fetchOwnInstagramPosts(driver: BrowserDriver, tabId: string): Promise<OwnPostsFetchOutcome> {
  await waitPageReady(driver, tabId, `!!document.querySelector('nav a[href^="/"] img')`, 8_000);
  const username = await driver.evaluate<string | null>(
    tabId,
    `(() => {
      const href = document.querySelector('nav a[href^="/"] img')?.closest('a')?.getAttribute('href') || '';
      return href.replace(/^\\/+|\\/+$/g, '').split('/')[0] || null;
    })()`,
  );
  if (!username) return { status: "ok", posts: [] };
  const data = await driver.evaluate<{ items?: Array<Record<string, unknown>> } | null>(
    tabId,
    `fetch(${JSON.stringify(`/api/v1/feed/user/${encodeURIComponent(username)}/username/?count=12`)}, {
      credentials: 'include',
      headers: { 'X-IG-App-ID': '936619743392459' }
    }).then(r => r.ok ? r.json() : null).catch(() => null)`,
  );
  const posts: CreatorPost[] = (data?.items ?? [])
    .filter((m) => typeof m.code === "string" && m.code.length > 0)
    .map((m) => {
      const code = String(m.code);
      const caption = (m.caption as { text?: string } | null)?.text ?? "";
      const takenAt = Number(m.taken_at) || 0;
      const isReel = m.product_type === "clips";
      return {
        postId: code,
        title: caption,
        url: `https://www.instagram.com/${isReel ? "reel" : "p"}/${code}/`,
        publishedAt: takenAt > 0 ? takenAt * 1000 : null,
        views: parseMetricNumber(m.play_count ?? m.view_count),
        likes: parseMetricNumber(m.like_count),
        comments: parseMetricNumber(m.comment_count),
        favorites: null,
        shares: parseMetricNumber(m.reshare_count),
      };
    });
  return { status: "ok", posts };
}

async function fetchDirectInstagramTarget(
  driver: BrowserDriver,
  tabId: string,
  target: MetricsSyncTarget,
): Promise<DirectTargetFetchOutcome> {
  const sc = extractPlatformPostId("instagram", target.externalUrl);
  const pk = sc ? decodeInstagramShortcodeToPk(sc) : null;
  if (!pk) return { status: "ok", item: null };
  const data = await driver.evaluate<{ items?: Array<Record<string, unknown>> } | null>(
    tabId,
    `fetch('/api/v1/media/${pk}/info/', {
      credentials: 'include',
      headers: { 'X-IG-App-ID': '936619743392459' }
    }).then(r => r.ok ? r.json() : null).catch(() => null)`,
  );
  const m = data?.items?.[0];
  if (!m) return { status: "ok", item: null };
  const takenAt = Number(m.taken_at) || 0;
  return {
    status: "ok",
    item: {
      recordId: target.recordId,
      externalUrl: target.externalUrl,
      publishedAt: takenAt > 0 ? takenAt * 1000 : null,
      views: parseMetricNumber(m.play_count ?? m.view_count),
      likes: parseMetricNumber(m.like_count),
      comments: parseMetricNumber(m.comment_count),
      favorites: null,
      shares: parseMetricNumber(m.reshare_count),
      extra: {},
    },
  };
}

export const instagramCollector: PlatformMetricsCollector = {
  platformId: "instagram",
  async collect(driver, targets: readonly MetricsSyncTarget[]): Promise<PlatformMetricsCollection> {
    if (targets.length === 0) return { status: "ok", items: [] };
    return withBackgroundTab(driver, "https://www.instagram.com/", 2_500, async (tabId) => {
      const info = await driver.getTab(tabId);
      if (!info || isLoginUrl(info.url) || (await driver.evaluate<boolean>(tabId, IG_LOGIN_DOM_EXPR))) {
        return { status: "not_logged_in" };
      }
      return collectWithOwnDiscovery({
        platformId: "instagram",
        targets,
        fetchOwnPosts: () => fetchOwnInstagramPosts(driver, tabId),
        fetchDirectTarget: (target) => fetchDirectInstagramTarget(driver, tabId, target),
      });
    });
  },
};
