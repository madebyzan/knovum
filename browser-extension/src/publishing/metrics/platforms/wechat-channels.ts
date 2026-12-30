import { isLoginUrl, waitPageReady, withBackgroundTab } from "../collector-primitives";
import { parseMetricNumber } from "../matching";
import type { CreatorPost, PlatformMetricsCollection, PlatformMetricsCollector } from "../metrics-contract";

export const wechatChannelsCollector: PlatformMetricsCollector = {
  platformId: "wechat_channels",
  async collect(driver): Promise<PlatformMetricsCollection> {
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
            statusText: string;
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
            const titleEl = el.querySelector('.post-title, [class*="title"], [class*="desc"]');
            const title = (titleEl?.textContent || '').trim() || (el.innerText || '').split('\\n').map(s => s.trim()).find(Boolean) || '';
            const statusText = [...el.querySelectorAll('[class*="status"], [class*="tag"], [class*="state"]')].map(n => (n.textContent || '').trim()).join(' ');
            const rec = { title, statusText, views: null, likes: null, comments: null, shares: null, recommend: null };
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
        const posts: CreatorPost[] = (raw ?? [])
          .filter((item) => item.title && !/草稿|未发表|已删除|审核不通过|定时发表/u.test(item.statusText))
          .map((item) => ({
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
