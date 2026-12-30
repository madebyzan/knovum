import { fetchJsonInCreatorTab } from "../collector-primitives";
import { parseMetricNumber } from "../matching";
import type { CreatorPost, PlatformMetricsCollection, PlatformMetricsCollector } from "../metrics-contract";

export const juejinCollector: PlatformMetricsCollector = {
  platformId: "juejin",
  async collect(driver): Promise<PlatformMetricsCollection> {
    const res = await fetchJsonInCreatorTab<{
      err_no?: number;
      data?: Array<{ article_id?: string; article_info?: Record<string, unknown> }>;
    }>(driver, {
      pageUrl: "https://juejin.cn/creator/content/article/essays",
      apiUrl: "https://api.juejin.cn/content_api/v1/article/query_list",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sort_type: 2, page_no: 1, page_size: 40 }),
    });
    if (res.status !== "ok") return { status: "not_logged_in" };
    const raw = res.data;
    if (!raw || (raw.err_no !== undefined && raw.err_no !== 0)) return { status: "not_logged_in" };
    const posts: CreatorPost[] = (raw.data ?? []).map((entry) => {
      const ai = entry.article_info ?? {};
      const id = entry.article_id || String(ai.article_id || "");
      const ctime = Number(ai.ctime || 0);
      return {
        postId: id || null,
        title: String(ai.title || ""),
        url: id ? `https://juejin.cn/post/${id}` : null,
        publishedAt: ctime > 0 ? ctime * 1000 : null,
        views: parseMetricNumber(ai.view_count),
        likes: parseMetricNumber(ai.digg_count),
        comments: parseMetricNumber(ai.comment_count),
        favorites: parseMetricNumber(ai.collect_count),
        shares: null,
      };
    });
    return { status: "ok", posts };
  },
};
