import { isLoginUrl, waitPageReady, withBackgroundTab } from "../collector-primitives";
import { parseMetricNumber } from "../matching";
import type { CreatorPost, PlatformMetricsCollection, PlatformMetricsCollector } from "../metrics-contract";

export const xiaohongshuCollector: PlatformMetricsCollector = {
  platformId: "xiaohongshu",
  async collect(driver): Promise<PlatformMetricsCollection> {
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
        const raw = await driver.evaluate<
          Array<{ id: string | null; title: string; statusText: string; nums: string[] }>
        >(
          tabId,
          `(() => [...document.querySelectorAll('.note-card, [class*="note-item"]')].map(card => {
          let id = null;
          try {
            const imp = JSON.parse(card.getAttribute('data-impression') || '{}');
            id = imp.noteTarget?.value?.noteId || null;
          } catch {}
          const title = (card.querySelector('.note-card__title, .title')?.textContent || '').trim();
          const statusEls = [...card.querySelectorAll('[class*="status"], [class*="tag"], [class*="badge"], [class*="time"]')];
          const statusText = statusEls.map(el => (el.textContent || '').trim()).join(' ');
          const nums = [...card.querySelectorAll('.note-card__stat')].map(el => (el.textContent || '').trim());
          return { id, title, statusText, nums };
        }))()`,
        );
        const posts: CreatorPost[] = (raw ?? [])
          .filter(
            (item) =>
              Boolean(item.id) &&
              !/未发布|草稿|已删除|审核未通过|笔记未通过|暂存|定时发布/u.test(item.statusText),
          )
          .map((item) => ({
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
