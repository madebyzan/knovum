import type { AdapterPlatformId } from "../composer/adapter-contract";
import { extractPlatformPostId, isTextContentMatch, PRE_CREATE_CLOCK_SKEW_MS } from "../metrics/matching";

export interface DirectPostPageSnapshot {
  readonly loggedInHandle: string | null;
  readonly authorHandle: string | null;
  readonly publishedAt: number | null;
  readonly texts: readonly string[];
}

export interface DirectPostEvalParams {
  readonly platformId: AdapterPlatformId;
  readonly url: string;
  readonly snapshot: DirectPostPageSnapshot | null;
  readonly matchText: string;
  readonly createdAt?: number;
}

export interface VerifyDirectPostTabParams {
  readonly tabId: number;
  readonly platformId: AdapterPlatformId;
  readonly url: string;
  readonly matchText: string;
  readonly createdAt?: number;
}

type PageSnapshotReader = (selectors: readonly string[], postId: string | null) => DirectPostPageSnapshot;

const RESERVED_X_HANDLES = new Set(["i", "home", "explore", "search", "notifications", "messages"]);

const CONTENT_SELECTORS: Partial<Record<AdapterPlatformId, readonly string[]>> = {
  x: ['article [data-testid="tweetText"]', 'main [data-testid="twitter-article-title"]'],
  juejin: ["h1.article-title", "article h1", "h1"],
  zhihu: ["h1.Post-Title", "h1.ZVideo-title", "article h1", "h1"],
  csdn: ["h1#articleContentId", "h1.title-article", "h1"],
  wechat_official: ["h1#activity-name", ".rich_media_title"],
  xiaohongshu: ["#detail-title", ".title", "#detail-desc", ".desc"],
  bilibili: ["h1.video-title", "h1"],
  douyin: ["h1", '[data-e2e="video-desc"]', '[data-e2e="detail-video-info"]'],
  youtube: ["ytd-watch-metadata h1", "h1.ytd-watch-metadata", "ytd-reel-video-renderer h2", "h1"],
  reddit: ["shreddit-post h1", 'h1[slot="title"]', "a.title", "h1"],
  instagram: ["article h1", "main h1", "main span[dir='auto']"],
  linkedin: [".feed-shared-update-v2__description", "article h1", "main h1"],
};

function cleanHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const normalized = raw
    .trim()
    .replace(/^@+/u, "")
    .replace(/^\/+|\/+$/gu, "")
    .toLowerCase();
  return normalized || null;
}

export function extractXStatusHandle(url: string): string | null {
  const match = /^https:\/\/(?:x|twitter)\.com\/([^/?#]+)\/status\/\d+/iu.exec(url.trim());
  const handle = cleanHandle(match?.[1]);
  return handle && !RESERVED_X_HANDLES.has(handle) ? handle : null;
}

function checkOwnership(
  platformId: AdapterPlatformId,
  url: string,
  snapshot: DirectPostPageSnapshot,
): boolean {
  const loggedIn = cleanHandle(snapshot.loggedInHandle);
  if (platformId === "x") {
    const urlHandle = extractXStatusHandle(url);
    if (!urlHandle || !loggedIn) return false;
    return urlHandle === loggedIn;
  }
  const author = cleanHandle(snapshot.authorHandle);
  return !(loggedIn && author && loggedIn !== author);
}

export function evaluateDirectPostMatch(params: DirectPostEvalParams): boolean {
  const { platformId, url, snapshot, matchText, createdAt } = params;
  if (!snapshot || !matchText.trim()) return false;
  if (!checkOwnership(platformId, url, snapshot)) return false;
  if (createdAt && snapshot.publishedAt && snapshot.publishedAt < createdAt - PRE_CREATE_CLOCK_SKEW_MS) {
    return false;
  }
  return snapshot.texts.some((candidate) => isTextContentMatch(matchText, candidate));
}

function readGenericDirectSnapshot(selectors: readonly string[]): DirectPostPageSnapshot {
  const texts: string[] = [];
  for (const el of document.querySelectorAll(selectors.join(", "))) {
    const txt = ((el as HTMLElement).innerText || el.textContent || "").trim();
    if (txt && !texts.includes(txt)) texts.push(txt);
    if (texts.length >= 6) break;
  }
  if (texts.length === 0 && document.title.trim()) texts.push(document.title.trim());
  return { loggedInHandle: null, authorHandle: null, publishedAt: null, texts };
}

function readXDirectSnapshot(selectors: readonly string[], postId: string | null): DirectPostPageSnapshot {
  const meHref =
    document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')?.getAttribute("href") ?? "";
  const loggedInHandle = meHref.replace(/^\/+|\/+$/gu, "").split("/")[0] || null;
  const focal = postId
    ? ([...document.querySelectorAll("article")].find((art) =>
        Boolean(art.querySelector(`a[href*="/status/${postId}"]`)),
      ) ?? null)
    : null;
  const scope: ParentNode = focal ?? document;
  const dt = scope.querySelector("time")?.getAttribute("datetime");
  const parsed = dt ? Date.parse(dt) : Number.NaN;
  const texts = [...scope.querySelectorAll(selectors.join(", "))]
    .map((el) => ((el as HTMLElement).innerText || el.textContent || "").trim())
    .filter(Boolean)
    .slice(0, 6);
  return {
    loggedInHandle,
    authorHandle: null,
    publishedAt: Number.isFinite(parsed) ? parsed : null,
    texts,
  };
}

function readInstagramDirectSnapshot(selectors: readonly string[]): DirectPostPageSnapshot {
  const meHref = document.querySelector('nav a[href^="/"] img')?.closest("a")?.getAttribute("href") ?? "";
  const authorHref =
    document.querySelector('article header a[href^="/"], main header a[href^="/"]')?.getAttribute("href") ??
    "";
  const texts = [...document.querySelectorAll(selectors.join(", "))]
    .map((el) => ((el as HTMLElement).innerText || el.textContent || "").trim())
    .filter(Boolean)
    .slice(0, 6);
  return {
    loggedInHandle: meHref.replace(/^\/+|\/+$/gu, "").split("/")[0] || null,
    authorHandle: authorHref.replace(/^\/+|\/+$/gu, "").split("/")[0] || null,
    publishedAt: null,
    texts,
  };
}

function readRedditDirectSnapshot(selectors: readonly string[]): DirectPostPageSnapshot {
  const postEl = document.querySelector("shreddit-post");
  const titleAttr = postEl?.getAttribute("post-title")?.trim();
  const author = [postEl?.getAttribute("author"), document.querySelector(".top-matter a.author")?.textContent]
    .map((v) => v?.trim())
    .find(Boolean);
  const loggedIn = [
    document.querySelector("shreddit-app")?.getAttribute("user-name"),
    document.querySelector("#header-bottom-right .user a")?.textContent,
  ]
    .map((v) => v?.trim())
    .find(Boolean);
  const domTexts = [...document.querySelectorAll(selectors.join(", "))]
    .map((el) => (el.textContent ?? "").trim())
    .filter(Boolean);
  const texts = (titleAttr ? [titleAttr, ...domTexts] : domTexts).slice(0, 6);
  return { loggedInHandle: loggedIn ?? null, authorHandle: author ?? null, publishedAt: null, texts };
}

export const SNAPSHOT_READERS: Readonly<
  Record<"generic" | "x" | "instagram" | "reddit", PageSnapshotReader>
> = {
  generic: readGenericDirectSnapshot,
  x: readXDirectSnapshot,
  instagram: readInstagramDirectSnapshot,
  reddit: readRedditDirectSnapshot,
};

function selectReader(platformId: AdapterPlatformId): PageSnapshotReader {
  if (platformId === "x") return SNAPSHOT_READERS.x;
  if (platformId === "instagram") return SNAPSHOT_READERS.instagram;
  if (platformId === "reddit") return SNAPSHOT_READERS.reddit;
  return SNAPSHOT_READERS.generic;
}

export async function verifyDirectPostTab(params: VerifyDirectPostTabParams): Promise<boolean> {
  const { tabId, platformId, url, matchText, createdAt } = params;
  if (!matchText.trim()) return false;
  const selectors = CONTENT_SELECTORS[platformId] ?? ["h1"];
  const postId = extractPlatformPostId(platformId, url);
  try {
    const results = (await chrome.scripting.executeScript({
      target: { tabId, allFrames: false },
      func: selectReader(platformId),
      args: [[...selectors], postId],
    })) as Array<{ result?: DirectPostPageSnapshot }>;
    const snapshot = results?.[0]?.result ?? null;
    return evaluateDirectPostMatch({
      platformId,
      url,
      snapshot,
      matchText,
      ...(createdAt ? { createdAt } : {}),
    });
  } catch {
    return false;
  }
}

const SCHEDULED_INDICATOR_RE = /(?:定时发布|定时发表|定时中|定时|已预约|待发布|scheduled)/iu;
const SCHEDULED_ITEM_SELECTORS = [
  "ytcp-video-row",
  ".note-card",
  '[class*="note-item"]',
  '[class*="video-card-"]',
  ".post-feed-item",
  ".article-card",
  ".archive-item",
  '[class*="article-item"]',
  '[class*="list-item"]',
  "tbody tr",
] as const;

export function readScheduledListSnapshot(selectors: readonly string[]): string[] {
  const wujieRoot = document.querySelector("wujie-app")?.shadowRoot;
  const roots: ParentNode[] = wujieRoot ? [document, wujieRoot] : [document];
  const joined = selectors.join(", ");
  const seen = new Set<string>();
  for (const root of roots) {
    for (const el of root.querySelectorAll(joined)) {
      const text = ((el as HTMLElement).innerText ?? el.textContent ?? "").trim();
      if (text.length > 0 && text.length <= 1200) seen.add(text);
      if (seen.size >= 40) return [...seen];
    }
  }
  return [...seen];
}

export function evaluateScheduledPageMatch(items: readonly string[], matchText: string): boolean {
  if (!matchText.trim()) return false;
  return items.some((itemText) => {
    if (!SCHEDULED_INDICATOR_RE.test(itemText)) return false;
    if (isTextContentMatch(matchText, itemText)) return true;
    return itemText.split(/\r?\n/u).some((line) => isTextContentMatch(matchText, line.trim()));
  });
}

export async function verifyScheduledListTab(params: {
  readonly tabId: number;
  readonly matchText: string;
}): Promise<boolean> {
  if (!params.matchText.trim()) return false;
  try {
    const results = (await chrome.scripting.executeScript({
      target: { tabId: params.tabId, allFrames: false },
      func: readScheduledListSnapshot,
      args: [[...SCHEDULED_ITEM_SELECTORS]],
    })) as Array<{ result?: string[] }>;
    const items = results?.[0]?.result ?? [];
    return evaluateScheduledPageMatch(items, params.matchText);
  } catch {
    return false;
  }
}
