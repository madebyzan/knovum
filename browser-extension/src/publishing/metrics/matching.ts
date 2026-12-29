import type { AdapterPayload, AdapterPlatformId } from "../engine/adapter-contract";
import type { CollectedRecordMetrics, CreatorPostItem, MetricsSyncTarget } from "./types";

const NUM_WITH_UNIT_RE = /([\d,.]+)\s*(?:([万千亿])|([wWkKmMbB])(?![a-zA-Z]))?/u;
const EMPTY_METRIC_TOKENS = new Set(["", "-", "—", "--"]);
const UNIT_MULTIPLIERS: Record<string, number> = {
  亿: 100_000_000,
  万: 10_000,
  w: 10_000,
  m: 1_000_000,
  b: 1_000_000_000,
  千: 1_000,
  k: 1_000,
};

const POST_ID_PATTERNS: Record<string, RegExp> = {
  bilibili: /\/video\/(BV[0-9A-Za-z]+)/iu,
  xiaohongshu: /\/(?:explore|discovery\/item)\/([0-9a-f]{16,32})/iu,
  douyin: /\/video\/(\d+)/u,
  youtube: /(?:youtu\.be\/|v=|\/shorts\/)([A-Za-z0-9_-]{8,16})/u,
  x: /\/status\/(\d+)/u,
  instagram: /\/(?:reel|p)\/([A-Za-z0-9_-]+)/u,
  juejin: /\/post\/(\d+)/u,
  csdn: /\/article\/details\/(\d+)/u,
  zhihu: /\/(?:p|zvideo)\/(\d+)/u,
  reddit: /\/comments\/([a-z0-9]+)/iu,
  linkedin: /(?:urn:li:(?:activity|ugcPost|share):|posts\/[^/?#]+-)(\d{10,})/iu,
};

export const PRE_CREATE_CLOCK_SKEW_MS = 15 * 60 * 1000;
const MAX_MATCH_SNIPPET_CHARS = 160;
const MIN_MATCH_SNIPPET_CHARS = 24;
const BODY_FIRST_PLATFORMS = new Set<AdapterPlatformId>(["instagram", "linkedin"]);

export function parseMetricNumber(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : null;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (EMPTY_METRIC_TOKENS.has(trimmed)) return null;
  const match = NUM_WITH_UNIT_RE.exec(trimmed);
  if (!match) return null;
  const base = Number.parseFloat(match[1]!.replaceAll(",", ""));
  if (!Number.isFinite(base)) return null;
  const mult = UNIT_MULTIPLIERS[(match[2] ?? match[3] ?? "").toLowerCase()] ?? 1;
  return Math.round(base * mult);
}

export function normalizeTitleForMatch(raw: string): string {
  return raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/https?:\/\/\S+/gu, "")
    .replace(/#[^\s#]+#/gu, "")
    .replace(/(?:^|\s)#[^\s#]+/gu, " ")
    .replace(/[\s\p{P}\p{S}]+/gu, "")
    .trim();
}

function hasAlphanumericContent(line: string): boolean {
  return line
    .split(/\s+/u)
    .filter((tok) => !tok.startsWith("#") && !/^https?:\/\//iu.test(tok))
    .some((tok) => /[\p{L}\p{N}]/u.test(tok));
}

function extractMatchSnippet(raw: string): string {
  const parts: string[] = [];
  let totalChars = 0;
  for (const rawLine of raw.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (parts.length === 0 && !hasAlphanumericContent(line)) continue;
    parts.push(line);
    totalChars += [...line].length;
    if (totalChars >= MIN_MATCH_SNIPPET_CHARS) break;
  }
  return parts.length > 0 ? [...parts.join(" ")].slice(0, MAX_MATCH_SNIPPET_CHARS).join("") : "";
}

function pickFirstNonEmpty(candidates: readonly string[]): string {
  return candidates.find((item) => item.length > 0) ?? "";
}

export function derivePublishMatchText(platformId: AdapterPlatformId, payload: AdapterPayload): string {
  const title = payload.title.trim();
  const bodySnippet = extractMatchSnippet(payload.plainText);
  const threadSnippet = extractMatchSnippet(payload.threadItems[0]?.text ?? "");
  if (platformId === "x" && payload.postMode !== "article") {
    return pickFirstNonEmpty([threadSnippet, bodySnippet, title]);
  }
  if (BODY_FIRST_PLATFORMS.has(platformId)) {
    return pickFirstNonEmpty([bodySnippet, title]);
  }
  return pickFirstNonEmpty([title, bodySnippet, threadSnippet]);
}

export function extractPlatformPostId(platformId: string, url: string | null | undefined): string | null {
  if (!url) return null;
  const pattern = POST_ID_PATTERNS[platformId];
  return pattern ? (pattern.exec(url)?.[1] ?? null) : null;
}

function matchesBySubstring(targetNorm: string, postNorm: string): boolean {
  if (targetNorm.length >= 8 && postNorm.includes(targetNorm)) return true;
  const minCovered = Math.max(12, Math.floor(targetNorm.length * 0.5));
  return postNorm.length >= minCovered && targetNorm.includes(postNorm);
}

function titleScore(targetNorm: string, postNorm: string): number {
  if (!targetNorm || !postNorm) return 0;
  if (targetNorm === postNorm) return 100;
  const shorter = Math.min(targetNorm.length, postNorm.length);
  if (shorter >= 6 && (postNorm.startsWith(targetNorm) || targetNorm.startsWith(postNorm))) return 85;
  return matchesBySubstring(targetNorm, postNorm) ? 70 : 0;
}

export function isTextContentMatch(expected: string, candidate: string): boolean {
  const expectedNorm = normalizeTitleForMatch(expected);
  const candidateNorm = normalizeTitleForMatch(candidate);
  if (!expectedNorm || !candidateNorm) return false;
  if (expectedNorm.length < 4) return expectedNorm === candidateNorm;
  return titleScore(expectedNorm, candidateNorm) > 0;
}

function toCollectedItem(target: MetricsSyncTarget, post: CreatorPostItem): CollectedRecordMetrics {
  return {
    recordId: target.recordId,
    externalUrl: post.url ?? target.externalUrl,
    publishedAt: post.publishedAt ?? null,
    views: post.views,
    likes: post.likes,
    comments: post.comments,
    favorites: post.favorites,
    shares: post.shares,
    extra: post.extra ?? {},
  };
}

function findDirectPostIndex(
  platformId: string,
  target: MetricsSyncTarget,
  posts: readonly CreatorPostItem[],
): number {
  const targetId = extractPlatformPostId(platformId, target.externalUrl);
  return posts.findIndex((post) => {
    if (target.externalUrl && post.url === target.externalUrl) return true;
    if (!targetId) return false;
    const postId = post.postId || extractPlatformPostId(platformId, post.url);
    return Boolean(postId && postId.toLowerCase() === targetId.toLowerCase());
  });
}

function isStaleForUnlinkedTarget(target: MetricsSyncTarget, post: CreatorPostItem): boolean {
  return Boolean(
    !target.externalUrl && post.publishedAt && post.publishedAt < target.createdAt - PRE_CREATE_CLOCK_SKEW_MS,
  );
}

function isBetterCandidate(
  score: number,
  timeDiff: number,
  bestScore: number,
  bestTimeDiff: number,
): boolean {
  return score > bestScore || (score === bestScore && timeDiff < bestTimeDiff);
}

function findBestTitleMatchIndex(
  target: MetricsSyncTarget,
  posts: readonly CreatorPostItem[],
  used: ReadonlySet<number>,
): number {
  const targetNorm = normalizeTitleForMatch(target.title);
  if (!targetNorm) return -1;
  const targetRefTime = target.scheduledAt ?? target.createdAt;
  let bestIdx = -1;
  let bestScore = 0;
  let bestTimeDiff = Number.POSITIVE_INFINITY;

  for (let i = 0; i < posts.length; i++) {
    const post = posts[i]!;
    if (used.has(i) || isStaleForUnlinkedTarget(target, post)) continue;
    const score = titleScore(targetNorm, normalizeTitleForMatch(post.title));
    if (score === 0) continue;
    const timeDiff = post.publishedAt ? Math.abs(post.publishedAt - targetRefTime) : 0;
    if (isBetterCandidate(score, timeDiff, bestScore, bestTimeDiff)) {
      bestScore = score;
      bestIdx = i;
      bestTimeDiff = timeDiff;
    }
  }
  return bestIdx;
}

export function matchTargetsToPosts(
  platformId: string,
  targets: readonly MetricsSyncTarget[],
  posts: readonly CreatorPostItem[],
): CollectedRecordMetrics[] {
  const results: CollectedRecordMetrics[] = [];
  const used = new Set<number>();
  const unmatched: MetricsSyncTarget[] = [];

  for (const target of targets) {
    const idx = findDirectPostIndex(platformId, target, posts);
    if (idx !== -1) {
      used.add(idx);
      results.push(toCollectedItem(target, posts[idx]!));
    } else {
      unmatched.push(target);
    }
  }

  for (const target of unmatched) {
    const idx = findBestTitleMatchIndex(target, posts, used);
    if (idx !== -1) {
      used.add(idx);
      results.push(toCollectedItem(target, posts[idx]!));
    }
  }

  return results;
}
