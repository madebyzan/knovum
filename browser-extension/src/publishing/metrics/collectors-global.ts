import { runSequential, sleep } from "../drivers/driver-contract";
import { isLoginUrl, waitPageReady, withBackgroundTab } from "./collectors-helpers";
import { extractPlatformPostId, parseMetricNumber } from "./matching";
import type {
  CollectedRecordMetrics,
  CreatorPostItem,
  MetricsSyncTarget,
  PlatformCollectResult,
  PlatformMetricsCollector,
} from "./types";

const IG_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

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
        Array<{ id: string | null; title: string; views: string; comments: string; likes: string }>
      >(
        tabId,
        `(() => [...document.querySelectorAll('ytcp-video-row')].map(row => {
          const a = row.querySelector('a#video-title');
          const href = a?.getAttribute('href') || '';
          const m = /\\/video\\/([^/]+)/.exec(href);
          return {
            id: m ? m[1] : null,
            title: (a?.textContent || '').trim(),
            views: (row.querySelector('.tablecell-views')?.textContent || '').trim(),
            comments: (row.querySelector('.tablecell-comments')?.textContent || '').trim(),
            likes: (row.querySelector('.tablecell-likes')?.textContent || '').trim(),
          };
        }))()`,
      );
      const posts: CreatorPostItem[] = (raw ?? []).map((item) => ({
        postId: item.id,
        title: item.title,
        url: item.id ? `https://youtu.be/${item.id}` : null,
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

export const xCollector: PlatformMetricsCollector = {
  platformId: "x",
  async collect(driver, targets: readonly MetricsSyncTarget[]): Promise<PlatformCollectResult> {
    const withUrls = targets.filter((t) => Boolean(extractPlatformPostId("x", t.externalUrl))).slice(0, 12);
    if (withUrls.length === 0) {
      return { status: "ok", items: [], message: "Add a published X post URL to sync metrics" };
    }
    const items: CollectedRecordMetrics[] = [];
    await runSequential(withUrls, async (target) => {
      const url = target.externalUrl!;
      const parsed = await withBackgroundTab(driver, url, 3_000, async (tabId) => {
        const info = await driver.getTab(tabId);
        if (!info || isLoginUrl(info.url)) return null;
        await waitPageReady(driver, tabId, `!!document.querySelector('article [role="group"]')`, 8_000);
        return driver.evaluate<string | null>(
          tabId,
          `document.querySelector('article [role="group"][aria-label]')?.getAttribute('aria-label') || null`,
        );
      });
      if (!parsed) return;
      const grab = (re: RegExp) => parseMetricNumber(re.exec(parsed)?.[1] ?? null);
      items.push({
        recordId: target.recordId,
        externalUrl: url,
        publishedAt: null,
        views: grab(/([\d.,]+[kKmMbB]?)\s*(?:views?|次查看)/iu),
        likes: grab(/([\d.,]+[kKmMbB]?)\s*(?:likes?|个喜欢)/iu),
        comments: grab(/([\d.,]+[kKmMbB]?)\s*(?:repl(?:y|ies)|条回复)/iu),
        favorites: grab(/([\d.,]+[kKmMbB]?)\s*(?:bookmarks?|次书签)/iu),
        shares: grab(/([\d.,]+[kKmMbB]?)\s*(?:reposts?|retweets?|次转帖)/iu),
        extra: {},
      });
    });
    return { status: "ok", items };
  },
};

export const instagramCollector: PlatformMetricsCollector = {
  platformId: "instagram",
  async collect(driver, targets: readonly MetricsSyncTarget[]): Promise<PlatformCollectResult> {
    const withUrls = targets
      .filter((t) => Boolean(extractPlatformPostId("instagram", t.externalUrl)))
      .slice(0, 12);
    if (withUrls.length === 0) {
      return { status: "ok", items: [], message: "Add a published Instagram URL to sync metrics" };
    }
    return withBackgroundTab(driver, "https://www.instagram.com/", 2_500, async (tabId) => {
      const info = await driver.getTab(tabId);
      if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
      const items: CollectedRecordMetrics[] = [];
      await runSequential(withUrls, async (target) => {
        const sc = extractPlatformPostId("instagram", target.externalUrl);
        const pk = sc ? decodeInstagramShortcodeToPk(sc) : null;
        if (!pk) return;
        const data = await driver.evaluate<{ items?: Array<Record<string, unknown>> } | null>(
          tabId,
          `fetch('/api/v1/media/${pk}/info/', {
            credentials: 'include',
            headers: { 'X-IG-App-ID': '936619743392459' }
          }).then(r => r.ok ? r.json() : null).catch(() => null)`,
        );
        const m = data?.items?.[0];
        if (!m) return;
        items.push({
          recordId: target.recordId,
          externalUrl: target.externalUrl,
          publishedAt: null,
          views: parseMetricNumber(m.play_count ?? m.view_count),
          likes: parseMetricNumber(m.like_count),
          comments: parseMetricNumber(m.comment_count),
          favorites: null,
          shares: parseMetricNumber(m.reshare_count),
          extra: {},
        });
      });
      return { status: "ok", items };
    });
  },
};
