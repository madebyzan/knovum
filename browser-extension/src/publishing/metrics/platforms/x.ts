import { type BrowserDriver, sleep } from "../../drivers/driver-contract";
import {
  collectWithOwnDiscovery,
  type DirectTargetFetchOutcome,
  isLoginUrl,
  type OwnPostsFetchOutcome,
  waitPageReady,
  withBackgroundTab,
} from "../collector-primitives";
import { extractPlatformPostId, isTextContentMatch, parseMetricNumber } from "../matching";
import type { CreatorPost, MetricsSyncTarget, PlatformMetricsCollector } from "../metrics-contract";

interface RawOwnXTweet {
  readonly id: string;
  readonly text: string;
  readonly url: string;
  readonly datetime: string | null;
  readonly aria: string | null;
}

const X_LOGIN_DOM_EXPR = `!!document.querySelector('input[autocomplete="username"], [data-testid="LoginForm_Login_Button"]')`;
const X_UNIT = "[万千亿wWkKmMbB]?";

function parseXMetricsAria(aria: string | null | undefined) {
  const text = aria ?? "";
  const grab = (re: RegExp) => parseMetricNumber(re.exec(text)?.[1] ?? null);
  return {
    views: grab(new RegExp(`([\\d.,]+\\s*${X_UNIT})\\s*(?:views?|次查看)`, "iu")),
    likes: grab(new RegExp(`([\\d.,]+\\s*${X_UNIT})\\s*(?:likes?|个喜欢)`, "iu")),
    comments: grab(new RegExp(`([\\d.,]+\\s*${X_UNIT})\\s*(?:repl(?:y|ies)|条回复)`, "iu")),
    favorites: grab(new RegExp(`([\\d.,]+\\s*${X_UNIT})\\s*(?:bookmarks?|次书签)`, "iu")),
    shares: grab(new RegExp(`([\\d.,]+\\s*${X_UNIT})\\s*(?:reposts?|retweets?|次转帖)`, "iu")),
  };
}

async function fetchOwnXPosts(driver: BrowserDriver): Promise<OwnPostsFetchOutcome> {
  return withBackgroundTab(driver, "https://x.com/home", 3_000, async (tabId) => {
    const info = await driver.getTab(tabId);
    if (!info || isLoginUrl(info.url) || (await driver.evaluate<boolean>(tabId, X_LOGIN_DOM_EXPR))) {
      return { status: "not_logged_in" as const };
    }
    const profileHref = await driver.waitFor<string | null>(
      tabId,
      `document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href') || null`,
      { timeoutMs: 10_000, intervalMs: 500 },
    );
    const ownHandle =
      profileHref
        ?.replace(/^\/+|\/+$/gu, "")
        .split("/")[0]
        ?.trim() || "";
    if (!ownHandle) return { status: "ok" as const, posts: [] };

    await driver.navigate(tabId, `https://x.com/${ownHandle}`);
    await sleep(2_000);
    await waitPageReady(
      driver,
      tabId,
      `document.querySelectorAll('article [data-testid="tweetText"], article [data-testid="twitter-article-title"]').length > 0`,
      12_000,
    );
    await sleep(800);

    const raw = await driver.evaluate<RawOwnXTweet[]>(
      tabId,
      `(() => {
        const own = ${JSON.stringify(ownHandle.toLowerCase())};
        const out = [];
        for (const art of document.querySelectorAll('article')) {
          const timeEl = art.querySelector('time');
          const link = timeEl?.closest('a[href*="/status/"]');
          const href = link?.getAttribute('href') || '';
          const m = /^\\/([^/?#]+)\\/status\\/(\\d+)/i.exec(href);
          if (!m || m[1].toLowerCase() !== own) continue;
          const textEl = art.querySelector('[data-testid="tweetText"], [data-testid="twitter-article-title"]');
          const text = (textEl?.innerText || '').trim();
          const aria = art.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label') || null;
          out.push({
            id: m[2],
            text,
            url: 'https://x.com/' + m[1] + '/status/' + m[2],
            datetime: timeEl?.getAttribute('datetime') || null,
            aria,
          });
          if (out.length >= 25) break;
        }
        return out;
      })()`,
    );

    const posts: CreatorPost[] = (raw ?? []).map((tweet) => {
      const parsedTime = tweet.datetime ? Date.parse(tweet.datetime) : Number.NaN;
      const metrics = parseXMetricsAria(tweet.aria);
      return {
        postId: tweet.id,
        title: tweet.text,
        url: tweet.url,
        publishedAt: Number.isFinite(parsedTime) ? parsedTime : null,
        views: metrics.views,
        likes: metrics.likes,
        comments: metrics.comments,
        favorites: metrics.favorites,
        shares: metrics.shares,
      };
    });
    return { status: "ok" as const, posts };
  });
}

async function fetchXDirectTarget(
  driver: BrowserDriver,
  target: MetricsSyncTarget,
): Promise<DirectTargetFetchOutcome> {
  const url = target.externalUrl!;
  const postId = extractPlatformPostId("x", url);
  return withBackgroundTab(driver, url, 3_000, async (tabId) => {
    const info = await driver.getTab(tabId);
    if (!info || isLoginUrl(info.url) || (await driver.evaluate<boolean>(tabId, X_LOGIN_DOM_EXPR))) {
      return { status: "not_logged_in" as const };
    }
    await waitPageReady(driver, tabId, `!!document.querySelector('article [role="group"]')`, 8_000);
    const aria = await driver.evaluate<string | null>(
      tabId,
      `(() => {
        const id = ${JSON.stringify(postId)};
        const arts = [...document.querySelectorAll('article')];
        const focal = (id && arts.find((a) => a.querySelector('a[href*="/status/' + id + '"]'))) || arts[0];
        return focal?.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label') || null;
      })()`,
    );
    if (!aria) return { status: "ok" as const, item: null };
    return {
      status: "ok" as const,
      item: {
        recordId: target.recordId,
        externalUrl: url,
        publishedAt: null,
        ...parseXMetricsAria(aria),
        extra: {},
      },
    };
  });
}

export async function hasScheduledXPost(driver: BrowserDriver, matchText: string): Promise<boolean> {
  if (!matchText.trim()) return false;
  return withBackgroundTab(driver, "https://x.com/compose/post/unsent/scheduled", 2_500, async (tabId) => {
    const info = await driver.getTab(tabId);
    if (!info || isLoginUrl(info.url)) return false;
    await waitPageReady(
      driver,
      tabId,
      `[...document.querySelectorAll('[role="dialog"]')].some((d) => /Scheduled|定时/i.test(d.innerText))`,
      10_000,
    );
    await sleep(800);
    const dialogs = await driver.evaluate<string[]>(
      tabId,
      `[...document.querySelectorAll('[role="dialog"]')].map((d) => (d.innerText || '').trim()).filter(Boolean)`,
    );
    return (dialogs ?? []).some((text) => isTextContentMatch(matchText, text));
  });
}

export const xCollector: PlatformMetricsCollector = {
  platformId: "x",
  collect(driver, targets) {
    return collectWithOwnDiscovery({
      platformId: "x",
      targets,
      fetchOwnPosts: () => fetchOwnXPosts(driver),
      fetchDirectTarget: (target) => fetchXDirectTarget(driver, target),
    });
  },
};
