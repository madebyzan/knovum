import { isLoginUrl, waitPageReady, withBackgroundTab } from "./collectors-helpers";
import { parseMetricNumber } from "./matching";
import type { CreatorPostItem, PlatformCollectResult, PlatformMetricsCollector } from "./types";

export const bilibiliCollector: PlatformMetricsCollector = {
  platformId: "bilibili",
  async collect(driver): Promise<PlatformCollectResult> {
    return withBackgroundTab(
      driver,
      "https://member.bilibili.com/platform/upload-manager/article",
      2_500,
      async (tabId) => {
        const info = await driver.getTab(tabId);
        if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
        const raw = await driver.evaluate<{ code?: number; data?: { arc_audits?: unknown[] } } | null>(
          tabId,
          `fetch('/x/web/archives?status=is_pubing,pubed,not_pubed&pn=1&ps=50&coop=1', { credentials: 'include' })
            .then(r => r.ok ? r.json() : null).catch(() => null)`,
        );
        if (!raw || raw.code === -101) return { status: "not_logged_in" };
        const list = (raw.data?.arc_audits ?? []) as Array<{
          Archive?: { bvid?: string; title?: string; pubtime?: number };
          stat?: Record<string, number>;
        }>;
        const posts: CreatorPostItem[] = list.map((row) => {
          const bvid = row.Archive?.bvid ?? null;
          const s = row.stat ?? {};
          return {
            postId: bvid,
            title: row.Archive?.title ?? "",
            url: bvid ? `https://www.bilibili.com/video/${bvid}` : null,
            publishedAt: row.Archive?.pubtime ? row.Archive.pubtime * 1000 : null,
            views: parseMetricNumber(s.view),
            likes: parseMetricNumber(s.like),
            comments: parseMetricNumber(s.reply),
            favorites: parseMetricNumber(s.favorite),
            shares: parseMetricNumber(s.share),
            extra: { coin: parseMetricNumber(s.coin), danmaku: parseMetricNumber(s.danmaku) },
          };
        });
        return { status: "ok", posts };
      },
    );
  },
};

export const xiaohongshuCollector: PlatformMetricsCollector = {
  platformId: "xiaohongshu",
  async collect(driver): Promise<PlatformCollectResult> {
    return withBackgroundTab(
      driver,
      "https://creator.xiaohongshu.com/new/note-manager",
      3_000,
      async (tabId) => {
        const info = await driver.getTab(tabId);
        if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
        await waitPageReady(
          driver,
          tabId,
          `document.querySelectorAll('.note-card, [class*="note-item"]').length > 0`,
          10_000,
        );
        const raw = await driver.evaluate<Array<{ id: string | null; title: string; nums: string[] }>>(
          tabId,
          `(() => [...document.querySelectorAll('.note-card')].map(card => {
          let id = null;
          try {
            const imp = JSON.parse(card.getAttribute('data-impression') || '{}');
            id = imp.noteTarget?.value?.noteId || null;
          } catch {}
          const title = (card.querySelector('.note-card__title, .title')?.textContent || '').trim();
          const nums = [...card.querySelectorAll('.note-card__stat')].map(el => (el.textContent || '').trim());
          return { id, title, nums };
        }))()`,
        );
        const posts: CreatorPostItem[] = (raw ?? []).map((item) => ({
          postId: item.id,
          title: item.title,
          url: item.id ? `https://www.xiaohongshu.com/explore/${item.id}` : null,
          views: parseMetricNumber(item.nums[0]),
          comments: parseMetricNumber(item.nums[1]),
          likes: parseMetricNumber(item.nums[2]),
          favorites: parseMetricNumber(item.nums[3]),
          shares: parseMetricNumber(item.nums[4]),
        }));
        return { status: "ok", posts };
      },
    );
  },
};

export const douyinCollector: PlatformMetricsCollector = {
  platformId: "douyin",
  async collect(driver): Promise<PlatformCollectResult> {
    return withBackgroundTab(
      driver,
      "https://creator.douyin.com/creator-micro/content/manage",
      3_000,
      async (tabId) => {
        const info = await driver.getTab(tabId);
        if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
        await waitPageReady(
          driver,
          tabId,
          `document.querySelectorAll('[class*="video-card-"]').length > 0`,
          10_000,
        );
        const raw = await driver.evaluate<
          Array<{
            id: string | null;
            title: string;
            createTime: number | null;
            stat: Record<string, unknown>;
          }>
        >(
          tabId,
          `(() => {
            const out = [];
            for (const card of document.querySelectorAll('[class*="video-card-"]')) {
              const fk = Object.keys(card).find(k => k.startsWith('__reactFiber'));
              if (!fk) continue;
              let cur = card[fk];
              for (let i = 0; i < 12 && cur; i++, cur = cur.return) {
                const p = cur.memoizedProps;
                if (!p) continue;
                for (const val of Object.values(p)) {
                  if (val && typeof val === 'object' && ('aweme_id' in val || 'item_id' in val)) {
                    out.push({
                      id: String(val.aweme_id || val.item_id || ''),
                      title: String(val.item_title || val.desc || ''),
                      createTime: Number(val.create_time || 0) || null,
                      stat: val.statistics || {},
                    });
                    cur = null;
                    break;
                  }
                }
              }
            }
            return out;
          })()`,
        );
        const posts: CreatorPostItem[] = (raw ?? []).map((item) => ({
          postId: item.id,
          title: item.title,
          url: item.id ? `https://www.douyin.com/video/${item.id}` : null,
          publishedAt: item.createTime ? item.createTime * 1000 : null,
          views: parseMetricNumber(item.stat.play_count),
          likes: parseMetricNumber(item.stat.digg_count),
          comments: parseMetricNumber(item.stat.comment_count),
          favorites: parseMetricNumber(item.stat.collect_count),
          shares: parseMetricNumber(item.stat.share_count),
        }));
        return { status: "ok", posts };
      },
    );
  },
};

export const wechatChannelsCollector: PlatformMetricsCollector = {
  platformId: "wechat_channels",
  async collect(driver): Promise<PlatformCollectResult> {
    return withBackgroundTab(
      driver,
      "https://channels.weixin.qq.com/platform/post/list",
      3_500,
      async (tabId) => {
        const info = await driver.getTab(tabId);
        if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
        await waitPageReady(
          driver,
          tabId,
          `(() => {
          const w = document.querySelector('wujie-app');
          const root = w && w.shadowRoot ? w.shadowRoot : document;
          return root.querySelectorAll('.post-feed-item').length > 0;
        })()`,
          10_000,
        );
        const raw = await driver.evaluate<
          Array<{
            title: string;
            views: string | null;
            likes: string | null;
            comments: string | null;
            shares: string | null;
            recommend: string | null;
          }>
        >(
          tabId,
          `(() => {
          const w = document.querySelector('wujie-app');
          const root = w && w.shadowRoot ? w.shadowRoot : document;
          return [...root.querySelectorAll('.post-feed-item')].map(el => {
            const title = (el.innerText || '').split('\\n').map(s => s.trim()).find(Boolean) || '';
            const rec = { title, views: null, likes: null, comments: null, shares: null, recommend: null };
            for (const item of el.querySelectorAll('.data-item')) {
              const cls = item.innerHTML || '';
              const num = (item.textContent || '').trim();
              if (/eyes/i.test(cls)) rec.views = num;
              else if (/outlined-like|heart/i.test(cls)) rec.likes = num;
              else if (/comment/i.test(cls)) rec.comments = num;
              else if (/share|forward/i.test(cls)) rec.shares = num;
              else if (/thumb/i.test(cls)) rec.recommend = num;
            }
            return rec;
          });
        })()`,
        );
        const posts: CreatorPostItem[] = (raw ?? []).map((item) => ({
          title: item.title,
          url: null,
          views: parseMetricNumber(item.views),
          likes: parseMetricNumber(item.likes),
          comments: parseMetricNumber(item.comments),
          favorites: null,
          shares: parseMetricNumber(item.shares),
          extra: { recommend: parseMetricNumber(item.recommend) },
        }));
        return { status: "ok", posts };
      },
    );
  },
};
