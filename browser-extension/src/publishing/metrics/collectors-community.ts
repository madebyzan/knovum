import { runSequential } from "../drivers/driver-contract";
import { isLoginUrl, waitPageReady, withBackgroundTab } from "./collectors-helpers";
import { extractPlatformPostId, parseMetricNumber } from "./matching";
import type {
  CollectedRecordMetrics,
  MetricsSyncTarget,
  PlatformCollectResult,
  PlatformMetricsCollector,
} from "./types";

type Driver = Parameters<PlatformMetricsCollector["collect"]>[0];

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

async function collectRedditPost(
  driver: Driver,
  tabId: string,
  target: MetricsSyncTarget,
): Promise<CollectedRecordMetrics | null> {
  const postId = extractPlatformPostId("reddit", target.externalUrl);
  if (!postId) return null;
  const data = await driver.evaluate<RedditListing[] | null>(
    tabId,
    `fetch(${JSON.stringify(`/comments/${postId}.json`)}, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .catch(() => null)`,
  );
  const post = data?.[0]?.data?.children?.[0]?.data;
  return post ? redditPostToMetrics(target, post) : null;
}

export const redditCollector: PlatformMetricsCollector = {
  platformId: "reddit",
  async collect(driver, targets: readonly MetricsSyncTarget[]): Promise<PlatformCollectResult> {
    const withUrls = targets
      .filter((t) => Boolean(extractPlatformPostId("reddit", t.externalUrl)))
      .slice(0, 12);
    if (withUrls.length === 0) {
      return { status: "ok", items: [], message: "Add a published Reddit post URL to sync metrics" };
    }
    return withBackgroundTab(driver, "https://www.reddit.com/", 2_500, async (tabId) => {
      const items: CollectedRecordMetrics[] = [];
      await runSequential(withUrls, async (target) => {
        const item = await collectRedditPost(driver, tabId, target);
        if (item) items.push(item);
      });
      return { status: "ok", items };
    });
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
    shares: aria('button[aria-label*="repost" i]'),
  };
})()`;

async function collectLinkedinTarget(
  driver: Driver,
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
