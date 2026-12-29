import { type BrowserDriver, sleep } from "../drivers/driver-contract";
import {
  collectWithOwnDiscovery,
  type DirectTargetFetchResult,
  isLoginUrl,
  type OwnPostsFetchResult,
  waitPageReady,
  withBackgroundTab,
} from "./collectors-helpers";
import { extractPlatformPostId, parseMetricNumber } from "./matching";
import type {
  CreatorPostItem,
  MetricsSyncTarget,
  PlatformCollectResult,
  PlatformMetricsCollector,
} from "./types";

const IG_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const YOUTUBE_SKIP_VISIBILITY_RE = /草稿|draft|定时|scheduled/iu;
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

export const youtubeCollector: PlatformMetricsCollector = {
  platformId: "youtube",
  async collect(driver): Promise<PlatformCollectResult> {
    return withBackgroundTab(driver, "https://studio.youtube.com/", 3_500, async (tabId) => {
      const info = await driver.getTab(tabId);
      if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
      const chMatch = /\/channel\/([^/?#]+)/u.exec(info.url);
      if (chMatch) {
        await driver.navigate(tabId, `https://studio.youtube.com/channel/${chMatch[1]}/videos/upload`);
        await sleep(2_500);
      }
      await waitPageReady(driver, tabId, `document.querySelectorAll('ytcp-video-row').length > 0`, 10_000);
      const raw = await driver.evaluate<
        Array<{
          id: string | null;
          title: string;
          visibility: string;
          views: string;
          comments: string;
          likes: string;
        }>
      >(
        tabId,
        `(() => [...document.querySelectorAll('ytcp-video-row')].map(row => {
          const a = row.querySelector('a#video-title');
          const href = a?.getAttribute('href') || '';
          const m = /\\/video\\/([^/]+)/.exec(href);
          return {
            id: m ? m[1] : null,
            title: (a?.textContent || '').trim(),
            visibility: (row.querySelector('.tablecell-visibility')?.textContent || '').trim(),
            views: (row.querySelector('.tablecell-views')?.textContent || '').trim(),
            comments: (row.querySelector('.tablecell-comments')?.textContent || '').trim(),
            likes: (row.querySelector('.tablecell-likes')?.textContent || '').trim(),
          };
        }))()`,
      );
      const posts: CreatorPostItem[] = (raw ?? [])
        .filter((item) => item.id && !YOUTUBE_SKIP_VISIBILITY_RE.test(item.visibility))
        .map((item) => ({
          postId: item.id,
          title: item.title,
          url: item.id ? `https://www.youtube.com/watch?v=${item.id}` : null,
          views: parseMetricNumber(item.views),
          likes: parseMetricNumber(item.likes),
          comments: parseMetricNumber(item.comments),
          favorites: null,
          shares: null,
        }));
      return { status: "ok", posts };
    });
  },
};

async function fetchOwnInstagramPosts(driver: BrowserDriver, tabId: string): Promise<OwnPostsFetchResult> {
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
  const posts: CreatorPostItem[] = (data?.items ?? [])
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
): Promise<DirectTargetFetchResult> {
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
  async collect(driver, targets: readonly MetricsSyncTarget[]): Promise<PlatformCollectResult> {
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
