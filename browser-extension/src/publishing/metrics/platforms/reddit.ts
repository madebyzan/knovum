import type { BrowserDriver } from "../../drivers/driver-contract";
import {
  collectWithOwnDiscovery,
  type DirectTargetFetchOutcome,
  type OwnPostsFetchOutcome,
  withBackgroundTab,
} from "../collector-primitives";
import { extractPlatformPostId, parseMetricNumber } from "../matching";
import type {
  CollectedRecordMetrics,
  CreatorPost,
  MetricsSyncTarget,
  PlatformMetricsCollection,
  PlatformMetricsCollector,
} from "../metrics-contract";

interface RedditListing {
  data?: { children?: Array<{ data?: Record<string, unknown> }> };
}

function redditPostToMetrics(
  target: MetricsSyncTarget,
  post: Record<string, unknown>,
): CollectedRecordMetrics {
  const created = Number(post.created_utc) || 0;
  return {
    recordId: target.recordId,
    externalUrl: target.externalUrl,
    publishedAt: created > 0 ? created * 1000 : null,
    views: parseMetricNumber(post.view_count),
    likes: parseMetricNumber(post.score ?? post.ups),
    comments: parseMetricNumber(post.num_comments),
    favorites: null,
    shares: parseMetricNumber(post.num_crossposts),
    extra: {},
  };
}

async function fetchDirectRedditTarget(
  driver: BrowserDriver,
  tabId: string,
  target: MetricsSyncTarget,
): Promise<DirectTargetFetchOutcome> {
  const postId = extractPlatformPostId("reddit", target.externalUrl);
  if (!postId) return { status: "ok", item: null };
  const data = await driver.evaluate<RedditListing[] | null>(
    tabId,
    `fetch(${JSON.stringify(`/comments/${postId}.json`)}, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .catch(() => null)`,
  );
  const post = data?.[0]?.data?.children?.[0]?.data;
  return { status: "ok", item: post ? redditPostToMetrics(target, post) : null };
}

async function fetchOwnRedditPosts(driver: BrowserDriver, tabId: string): Promise<OwnPostsFetchOutcome> {
  const me = await driver.evaluate<{ data?: { name?: string } } | null>(
    tabId,
    `fetch('/api/me.json', { credentials: 'include' }).then(r => r.ok ? r.json() : null).catch(() => null)`,
  );
  const username = me?.data?.name?.trim();
  if (!username) return { status: "not_logged_in" };
  const listing = await driver.evaluate<RedditListing | null>(
    tabId,
    `fetch(${JSON.stringify(`/user/${encodeURIComponent(username)}/submitted.json?limit=25`)}, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .catch(() => null)`,
  );
  const posts: CreatorPost[] = (listing?.data?.children ?? [])
    .map((child) => child.data)
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d.id === "string"))
    .map((post) => {
      const created = Number(post.created_utc) || 0;
      const permalink = typeof post.permalink === "string" ? post.permalink : "";
      return {
        postId: String(post.id),
        title: String(post.title || ""),
        url: permalink ? `https://www.reddit.com${permalink}` : null,
        publishedAt: created > 0 ? created * 1000 : null,
        views: parseMetricNumber(post.view_count),
        likes: parseMetricNumber(post.score ?? post.ups),
        comments: parseMetricNumber(post.num_comments),
        favorites: null,
        shares: parseMetricNumber(post.num_crossposts),
      };
    });
  return { status: "ok", posts };
}

export const redditCollector: PlatformMetricsCollector = {
  platformId: "reddit",
  async collect(driver, targets: readonly MetricsSyncTarget[]): Promise<PlatformMetricsCollection> {
    if (targets.length === 0) return { status: "ok", items: [] };
    return withBackgroundTab(driver, "https://www.reddit.com/", 2_500, async (tabId) =>
      collectWithOwnDiscovery({
        platformId: "reddit",
        targets,
        fetchOwnPosts: () => fetchOwnRedditPosts(driver, tabId),
        fetchDirectTarget: (target) => fetchDirectRedditTarget(driver, tabId, target),
      }),
    );
  },
};
