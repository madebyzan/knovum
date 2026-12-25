import { isLoginUrl, withBackgroundTab } from "./collectors-helpers";
import { parseMetricNumber } from "./matching";
import type { CreatorPostItem, PlatformCollectResult, PlatformMetricsCollector } from "./types";

export const juejinCollector: PlatformMetricsCollector = {
  platformId: "juejin",
  async collect(driver): Promise<PlatformCollectResult> {
    return withBackgroundTab(
      driver,
      "https://juejin.cn/creator/content/article/essays",
      2_500,
      async (tabId) => {
        const info = await driver.getTab(tabId);
        if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
        const raw = await driver.evaluate<{
          err_no?: number;
          data?: Array<{ article_id?: string; article_info?: Record<string, unknown> }>;
        } | null>(
          tabId,
          `fetch('https://api.juejin.cn/content_api/v1/article/query_list', {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sort_type: 2, page_no: 1, page_size: 40 })
        }).then(r => r.ok ? r.json() : null).catch(() => null)`,
        );
        if (!raw || (raw.err_no !== undefined && raw.err_no !== 0)) return { status: "not_logged_in" };
        const posts: CreatorPostItem[] = (raw.data ?? []).map((entry) => {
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
    );
  },
};

export const csdnCollector: PlatformMetricsCollector = {
  platformId: "csdn",
  async collect(driver): Promise<PlatformCollectResult> {
    return withBackgroundTab(driver, "https://mp.csdn.net/mp_blog/manage/article", 2_500, async (tabId) => {
      const info = await driver.getTab(tabId);
      if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
      const raw = await driver.evaluate<{
        code?: number;
        data?: { list?: Array<Record<string, unknown>> };
      } | null>(
        tabId,
        `fetch('https://bizapi.csdn.net/blog/phoenix/console/v1/article/list?page=1&pageSize=40', {
          credentials: 'include'
        }).then(r => r.ok ? r.json() : null).catch(() => null)`,
      );
      if (!raw || raw.code === 401) return { status: "not_logged_in" };
      const posts: CreatorPostItem[] = (raw.data?.list ?? []).map((item) => ({
        postId: String(item.articleId || item.ArticleId || "") || null,
        title: String(item.title || ""),
        url: typeof item.url === "string" && item.url ? item.url : null,
        views: parseMetricNumber(item.viewCount),
        likes: parseMetricNumber(item.diggCount),
        comments: parseMetricNumber(item.commentCount),
        favorites: parseMetricNumber(item.collectCount),
        shares: null,
      }));
      return { status: "ok", posts };
    });
  },
};

export const zhihuCollector: PlatformMetricsCollector = {
  platformId: "zhihu",
  async collect(driver): Promise<PlatformCollectResult> {
    return withBackgroundTab(
      driver,
      "https://www.zhihu.com/creator/manage/creation/article",
      2_500,
      async (tabId) => {
        const info = await driver.getTab(tabId);
        if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
        const raw = await driver.evaluate<{
          data?: Array<{
            data?: { id?: string | number; title?: string; url?: string; created?: number };
            reaction?: Record<string, unknown>;
          }>;
        } | null>(
          tabId,
          `fetch('/api/v4/creators/creations/v2/article?limit=30&offset=0&need_co_creation=1', {
          credentials: 'include'
        }).then(r => r.ok ? r.json() : null).catch(() => null)`,
        );
        if (!raw?.data) return { status: "not_logged_in" };
        const posts: CreatorPostItem[] = raw.data.map((row) => {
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
    );
  },
};

interface WechatAppMsgEx {
  title?: string;
  link?: string;
  create_time?: number;
  read_num?: number;
  like_num?: number;
  comment_num?: number;
}

function parseWechatPublishPage(rawPage: string): CreatorPostItem[] {
  const page = JSON.parse(rawPage) as { publish_list?: Array<{ publish_info?: string }> };
  const posts: CreatorPostItem[] = [];
  for (const item of page.publish_list ?? []) {
    if (!item.publish_info) continue;
    try {
      const pi = JSON.parse(item.publish_info) as { appmsgex?: WechatAppMsgEx[] };
      for (const msg of pi.appmsgex ?? []) {
        posts.push({
          title: msg.title ?? "",
          url: msg.link ?? null,
          publishedAt: msg.create_time ? msg.create_time * 1000 : null,
          views: parseMetricNumber(msg.read_num),
          likes: parseMetricNumber(msg.like_num),
          comments: parseMetricNumber(msg.comment_num),
          favorites: null,
          shares: null,
        });
      }
    } catch {
      // Ignore malformed entry.
    }
  }
  return posts;
}

export const wechatOfficialCollector: PlatformMetricsCollector = {
  platformId: "wechat_official",
  async collect(driver): Promise<PlatformCollectResult> {
    return withBackgroundTab(driver, "https://mp.weixin.qq.com/", 3_000, async (tabId) => {
      const info = await driver.getTab(tabId);
      const token = info ? /[?&]token=(\d+)/u.exec(info.url)?.[1] : null;
      if (!token) return { status: "not_logged_in" };
      const raw = await driver.evaluate<{ publish_page?: string } | null>(
        tabId,
        `fetch('/cgi-bin/appmsgpublish?sub=list&begin=0&count=20&query=&type=101_1&free_publish_type=1&sub_action=list_ex&token=${token}&lang=zh_CN&f=json&ajax=1', {
          credentials: 'include'
        }).then(r => r.ok ? r.json() : null).catch(() => null)`,
      );
      return { status: "ok", posts: raw?.publish_page ? parseWechatPublishPage(raw.publish_page) : [] };
    });
  },
};
