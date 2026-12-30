import { fetchJsonInCreatorTab } from "../collector-primitives";
import { parseMetricNumber } from "../matching";
import type { CreatorPost, PlatformMetricsCollection, PlatformMetricsCollector } from "../metrics-contract";

export const csdnCollector: PlatformMetricsCollector = {
  platformId: "csdn",
  async collect(driver): Promise<PlatformMetricsCollection> {
    const res = await fetchJsonInCreatorTab<{
      code?: number;
      data?: { list?: Array<Record<string, unknown>> };
    }>(driver, {
      pageUrl: "https://mp.csdn.net/mp_blog/manage/article",
      apiUrl: "https://bizapi.csdn.net/blog/phoenix/console/v1/article/list?page=1&pageSize=40",
    });
    if (res.status !== "ok") return { status: "not_logged_in" };
    const raw = res.data;
    if (!raw || raw.code === 401) return { status: "not_logged_in" };
    const posts: CreatorPost[] = (raw.data?.list ?? [])
      .filter((item) => {
        const url = typeof item.url === "string" ? item.url : "";
        const statusText = String(item.statusName ?? item.status ?? "");
        return (
          /\/article\/details\/\d+/iu.test(url) &&
          Number(item.status) !== 2 &&
          !/草稿|draft/iu.test(statusText)
        );
      })
      .map((item) => {
        const rawTime = item.postTime ?? item.createTime;
        const parsedTime =
          typeof rawTime === "number"
            ? rawTime > 1e12
              ? rawTime
              : rawTime * 1000
            : typeof rawTime === "string"
              ? Date.parse(rawTime)
              : Number.NaN;
        return {
          postId: String(item.articleId || item.ArticleId || "") || null,
          title: String(item.title || ""),
          url: String(item.url),
          publishedAt: Number.isFinite(parsedTime) ? parsedTime : null,
          views: parseMetricNumber(item.viewCount),
          likes: parseMetricNumber(item.diggCount),
          comments: parseMetricNumber(item.commentCount),
          favorites: parseMetricNumber(item.collectCount),
          shares: null,
        };
      });
    return { status: "ok", posts };
  },
};
