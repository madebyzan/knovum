import { isLoginUrl, waitPageReady, withBackgroundTab } from "../collector-primitives";
import { parseMetricNumber } from "../matching";
import type { CreatorPost, PlatformMetricsCollection, PlatformMetricsCollector } from "../metrics-contract";

export const douyinCollector: PlatformMetricsCollector = {
  platformId: "douyin",
  async collect(driver): Promise<PlatformMetricsCollection> {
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
              outer: for (let i = 0; i < 12 && cur; i++, cur = cur.return) {
                const p = cur.memoizedProps;
                if (!p) continue;
                for (const val of Object.values(p)) {
                  if (val && typeof val === 'object' && ('aweme_id' in val || 'item_id' in val)) {
                    const id = String(val.aweme_id || val.item_id || '');
                    if (!id || val.is_draft === true || val.status === 'draft') break outer;
                    out.push({
                      id,
                      title: String(val.item_title || val.desc || ''),
                      createTime: Number(val.create_time || 0) || null,
                      stat: val.statistics || {},
                    });
                    break outer;
                  }
                }
              }
            }
            return out;
          })()`,
        );
        const posts: CreatorPost[] = (raw ?? []).map((item) => ({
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
