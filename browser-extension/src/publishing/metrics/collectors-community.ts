import { type BrowserDriver, runSequential } from "../drivers/driver-contract";
import {
  collectWithOwnDiscovery,
  type DirectTargetFetchResult,
  isLoginUrl,
  type OwnPostsFetchResult,
  waitPageReady,
  withBackgroundTab,
} from "./collectors-helpers";
import { extractPlatformPostId, parseMetricNumber } from "./matching";
import type {
  CollectedRecordMetrics,
  CreatorPostItem,
  MetricsSyncTarget,
  PlatformCollectResult,
  PlatformMetricsCollector,
} from "./types";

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
): Promise<DirectTargetFetchResult> {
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

async function fetchOwnRedditPosts(driver: BrowserDriver, tabId: string): Promise<OwnPostsFetchResult> {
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
  const posts: CreatorPostItem[] = (listing?.data?.children ?? [])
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
  async collect(driver, targets: readonly MetricsSyncTarget[]): Promise<PlatformCollectResult> {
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

const LINKEDIN_COUNTS_EXPR = `(() => {
  const root = document.querySelector('.social-details-social-counts, [class*="social-counts"]');
  const text = (sel, scope = document) => scope?.querySelector(sel)?.textContent?.trim() || null;
  const aria = (sel) => root?.querySelector(sel)?.getAttribute('aria-label') || text(sel, root);
  return {
    views: text('a[href*="analytics"] strong, .ca-entry-point__num-views'),
    likes: aria('button[aria-label*="reaction" i], .social-details-social-counts__reactions-count'),
    comments: aria('button[aria-label*="comment" i], .social-details-social-counts__comments'),
    shares: aria('button[aria-label*="repost" i], .social-details-social-counts__reposts'),
  };
})()`;

async function collectLinkedinTarget(
  driver: BrowserDriver,
  target: MetricsSyncTarget,
): Promise<{ loggedOut: true } | { loggedOut: false; item: CollectedRecordMetrics | null }> {
  const url = target.externalUrl!;
  const res = await withBackgroundTab(driver, url, 3_000, async (tabId) => {
    const info = await driver.getTab(tabId);
    if (!info || isLoginUrl(info.url)) return { loggedOut: true as const };
    await waitPageReady(
      driver,
      tabId,
      `!!document.querySelector('.social-details-social-counts, [class*="social-counts"]')`,
      8_000,
    );
    const raw = await driver.evaluate<Record<"views" | "likes" | "comments" | "shares", string | null>>(
      tabId,
      LINKEDIN_COUNTS_EXPR,
    );
    return { loggedOut: false as const, raw };
  });
  if (res.loggedOut) return { loggedOut: true };
  const views = parseMetricNumber(res.raw?.views);
  const likes = parseMetricNumber(res.raw?.likes);
  const comments = parseMetricNumber(res.raw?.comments);
  const shares = parseMetricNumber(res.raw?.shares);
  if ([views, likes, comments, shares].every((v) => v === null)) return { loggedOut: false, item: null };
  return {
    loggedOut: false,
    item: {
      recordId: target.recordId,
      externalUrl: url,
      publishedAt: null,
      views,
      likes,
      comments,
      favorites: null,
      shares,
      extra: {},
    },
  };
}

export const linkedinCollector: PlatformMetricsCollector = {
  platformId: "linkedin",
  async collect(driver, targets: readonly MetricsSyncTarget[]): Promise<PlatformCollectResult> {
    const withUrls = targets
      .filter((t) => Boolean(extractPlatformPostId("linkedin", t.externalUrl)))
      .slice(0, 12);
    if (withUrls.length === 0) {
      return { status: "ok", items: [], message: "Add a published LinkedIn post URL to sync metrics" };
    }
    const items: CollectedRecordMetrics[] = [];
    let notLoggedIn = false;
    await runSequential(withUrls, async (target) => {
      if (notLoggedIn) return;
      const res = await collectLinkedinTarget(driver, target);
      if (res.loggedOut) notLoggedIn = true;
      else if (res.item) items.push(res.item);
    });
    if (notLoggedIn && items.length === 0) return { status: "not_logged_in" };
    return { status: "ok", items };
  },
};
