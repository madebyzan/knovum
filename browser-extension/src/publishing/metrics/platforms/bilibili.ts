import { fetchJsonInCreatorTab } from "../collector-primitives";
import { parseMetricNumber } from "../matching";
import type { CreatorPost, PlatformMetricsCollection, PlatformMetricsCollector } from "../metrics-contract";

export const bilibiliCollector: PlatformMetricsCollector = {
  platformId: "bilibili",
  async collect(driver): Promise<PlatformMetricsCollection> {
    const res = await fetchJsonInCreatorTab<{ code?: number; data?: { arc_audits?: unknown[] } }>(driver, {
      pageUrl: "https://member.bilibili.com/platform/upload-manager/article",
      apiUrl: "/x/web/archives?status=is_pubing,pubed&pn=1&ps=50&coop=1",
    });
    if (res.status !== "ok") return { status: "not_logged_in" };
    const raw = res.data;
    if (!raw || raw.code === -101) return { status: "not_logged_in" };
    const list = (raw.data?.arc_audits ?? []) as Array<{
      Archive?: { bvid?: string; title?: string; pubtime?: number };
      stat?: Record<string, number>;
    }>;
    const posts: CreatorPost[] = list.map((row) => {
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
};
