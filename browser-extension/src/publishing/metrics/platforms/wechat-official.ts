import { extractWechatToken } from "../../composer/dom-expr";
import { withBackgroundTab } from "../collector-primitives";
import { parseMetricNumber } from "../matching";
import type { CreatorPost, PlatformMetricsCollection, PlatformMetricsCollector } from "../metrics-contract";

interface WechatAppMsgEx {
  title?: string;
  link?: string;
  create_time?: number;
  read_num?: number;
  like_num?: number;
  comment_num?: number;
}

function parseWechatPublishPage(rawPage: string): CreatorPost[] {
  const page = JSON.parse(rawPage) as { publish_list?: Array<{ publish_info?: string }> };
  const posts: CreatorPost[] = [];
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
  async collect(driver): Promise<PlatformMetricsCollection> {
    return withBackgroundTab(driver, "https://mp.weixin.qq.com/", 3_000, async (tabId) => {
      const info = await driver.getTab(tabId);
      const token = info ? extractWechatToken(info.url) : null;
      if (!token) return { status: "not_logged_in" };
      const apiUrl = `/cgi-bin/appmsgpublish?sub=list&begin=0&count=20&query=&type=101_1&free_publish_type=1&sub_action=list_ex&token=${encodeURIComponent(token)}&lang=zh_CN&f=json&ajax=1`;
      const raw = await driver.evaluate<{ publish_page?: string } | null>(
        tabId,
        `fetch(${JSON.stringify(apiUrl)}, { credentials: 'include' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)`,
      );
      return { status: "ok", posts: raw?.publish_page ? parseWechatPublishPage(raw.publish_page) : [] };
    });
  },
};
