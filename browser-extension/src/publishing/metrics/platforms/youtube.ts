import { sleep } from "../../drivers/driver-contract";
import { isLoginUrl, waitPageReady, withBackgroundTab } from "../collector-primitives";
import { parseMetricNumber } from "../matching";
import type { CreatorPost, PlatformMetricsCollection, PlatformMetricsCollector } from "../metrics-contract";

const YOUTUBE_SKIP_VISIBILITY_RE = /草稿|draft|定时|scheduled/iu;

export const youtubeCollector: PlatformMetricsCollector = {
  platformId: "youtube",
  async collect(driver): Promise<PlatformMetricsCollection> {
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
      const posts: CreatorPost[] = (raw ?? [])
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
