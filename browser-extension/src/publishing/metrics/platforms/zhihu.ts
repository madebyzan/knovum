import { fetchJsonInCreatorTab } from "../collector-primitives";
import { parseMetricNumber } from "../matching";
import type { CreatorPost, PlatformMetricsCollection, PlatformMetricsCollector } from "../metrics-contract";

export const zhihuCollector: PlatformMetricsCollector = {
  platformId: "zhihu",
  async collect(driver): Promise<PlatformMetricsCollection> {
    const res = await fetchJsonInCreatorTab<{
      data?: Array<{
        data?: { id?: string | number; title?: string; url?: string; created?: number };
        reaction?: Record<string, unknown>;
      }>;
    }>(driver, {
      pageUrl: "https://www.zhihu.com/creator/manage/creation/article",
      apiUrl: "/api/v4/creators/creations/v2/article?limit=30&offset=0&need_co_creation=1",
    });
    if (res.status !== "ok" || !res.data?.data) return { status: "not_logged_in" };
    const posts: CreatorPost[] = res.data.data.map((row) => {
      const d = row.data ?? {};
      const r = row.reaction ?? {};
      const id = d.id == null ? null : String(d.id);
      return {
        postId: id,
        title: String(d.title || ""),
        url: d.url || (id ? `https://zhuanlan.zhihu.com/p/${id}` : null),
        publishedAt: d.created ? d.created * 1000 : null,
        views: parseMetricNumber(r.read_count ?? r.play_count),
        likes: parseMetricNumber(r.vote_up_count ?? r.voteup_count),
        comments: parseMetricNumber(r.comment_count),
        favorites: parseMetricNumber(r.collect_count),
        shares: parseMetricNumber(r.share_count),
      };
    });
    return { status: "ok", posts };
  },
};
