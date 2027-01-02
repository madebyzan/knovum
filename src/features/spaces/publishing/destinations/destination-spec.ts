import { escapeRegExp } from "es-toolkit";

import type { PublishPostMode } from "../../../../shared/contracts/generated/spaces/PublishPostMode";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";

export type PlatformRegion = "china" | "international";
type PlatformArchetype = "long_article" | "image_feed" | "short_thread";
type PlatformRichFormat = "inline_html" | "markdown" | "plain_text";
export type PlatformMediaMode =
  | "images_only"
  | "video_required"
  | "video_with_cover_or_images"
  | "video_or_images";

export interface PlatformContentCapabilities {
  /** Native LaTeX (`$...$`/`$$...$$`) vs human-readable Unicode conversion. */
  readonly math: "latex" | "unicode";
  /** Native Mermaid/diagram fences vs rasterizing diagrams into 2x PNG images. */
  readonly diagrams: "native" | "rasterize";
  /** Callout (`> [!NOTE]`) handling: styled HTML card, clean blockquote, or plain paragraph. */
  readonly callouts: "styled" | "blockquote" | "plain";
  /** Whether fenced code blocks are retained or stripped on non-technical platforms. */
  readonly codeBlocks: "keep" | "strip";
  /** Whether Markdown horizontal rules (`---`) are retained or stripped. */
  readonly horizontalRules: "keep" | "strip";
  /** External link presentation: inline links, WeChat numbered footnotes, or stripped raw URLs. */
  readonly externalLinks: "inline" | "footnotes" | "strip_url";
  /** Bullet prefix when rendering Markdown list items as plain text. */
  readonly listBullet: string;
}

function defaultCapabilitiesFor(richFormat: PlatformRichFormat): PlatformContentCapabilities {
  if (richFormat === "plain_text") {
    return {
      math: "unicode",
      diagrams: "rasterize",
      callouts: "plain",
      codeBlocks: "strip",
      horizontalRules: "strip",
      externalLinks: "inline",
      listBullet: "• ",
    };
  }
  return {
    math: "latex",
    diagrams: "rasterize",
    callouts: "blockquote",
    codeBlocks: "keep",
    horizontalRules: "keep",
    externalLinks: "inline",
    listBullet: "• ",
  };
}

export const PUBLISH_MB = 1024 * 1024;

interface PlatformScheduleConstraint {
  readonly minAheadMinutes: number;
  readonly maxAheadDays: number;
  readonly singlePostOnly?: boolean;
}

export interface PlatformDestinationSpec {
  readonly id: SocialPlatformId;
  readonly region: PlatformRegion;
  readonly archetype: PlatformArchetype;
  readonly richFormat: PlatformRichFormat;
  readonly supportsTitle: boolean;
  readonly supportsDigest: boolean;
  readonly supportsThread: boolean;
  readonly supportsSubreddit: boolean;
  readonly mediaMode: PlatformMediaMode;
  readonly requiresMedia: boolean;
  readonly maxVideoCovers: number;
  readonly scheduleConstraint: PlatformScheduleConstraint | null;
  readonly maxTitleChars: number;
  readonly maxDigestChars: number;
  readonly maxBodyChars: number;
  readonly maxTags: number;
  readonly maxImages: number;
  readonly maxImageBytes: number;
  readonly maxVideoBytes: number;
  readonly recommendedRatios: readonly string[];
  readonly capabilities: PlatformContentCapabilities;
  readonly weightedCjk: boolean;
  readonly urlWeight: number | null;
  readonly composeUrl: string;
  readonly buildWebIntentUrl?:
    | ((payload: {
        title: string;
        plainText: string;
        subreddit?: string;
        postMode?: PublishPostMode | null;
      }) => string)
    | undefined;
  readonly promptGuide: string;
}

interface DestinationSpecInput {
  id: SocialPlatformId;
  region: PlatformRegion;
  archetype: PlatformArchetype;
  richFormat: PlatformRichFormat;
  supportsTitle?: boolean;
  supportsDigest?: boolean;
  supportsThread?: boolean;
  supportsSubreddit?: boolean;
  mediaMode?: PlatformMediaMode;
  requiresMedia?: boolean;
  maxVideoCovers?: number;
  scheduleConstraint?: PlatformScheduleConstraint | null;
  maxTitleChars?: number;
  maxDigestChars?: number;
  maxBodyChars: number;
  maxTags: number;
  maxImages: number;
  maxImageBytes: number;
  maxVideoBytes?: number;
  recommendedRatios: readonly string[];
  capabilities?: Partial<PlatformContentCapabilities>;
  weightedCjk?: boolean;
  urlWeight?: number | null;
  composeUrl: string;
  buildWebIntentUrl?: PlatformDestinationSpec["buildWebIntentUrl"];
  promptGuide: string;
}

export function defineDestinationSpec(input: DestinationSpecInput): PlatformDestinationSpec {
  const { capabilities, ...rest } = input;
  return {
    supportsTitle: false,
    supportsDigest: false,
    supportsThread: false,
    supportsSubreddit: false,
    mediaMode: "images_only",
    requiresMedia: false,
    maxVideoCovers: 0,
    scheduleConstraint: null,
    maxTitleChars: 0,
    maxDigestChars: 0,
    maxVideoBytes: 0,
    capabilities: { ...defaultCapabilitiesFor(input.richFormat), ...capabilities },
    weightedCjk: false,
    urlWeight: null,
    ...rest,
  };
}

export const BARE_URL_RE = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/giu;
const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/u;

/** Code-point-safe truncation that never splits UTF-16 surrogate pairs (e.g. emojis). */
export function truncateCodePoints(text: string, maxCodePoints: number): string {
  if (maxCodePoints <= 0) return "";
  const chars = [...text];
  return chars.length <= maxCodePoints ? text : chars.slice(0, maxCodePoints).join("");
}

export const X_PREMIUM_MAX_CHARS = 25_000;
export type XAccountTier = "standard" | "premium";
export type XPostFormat = "single" | "thread";

export interface XComposeOptions {
  readonly tier: XAccountTier;
  readonly format: XPostFormat;
}

export function effectivePlatformLimits(
  spec: PlatformDestinationSpec,
  xOptions?: XComposeOptions | undefined,
): { readonly maxBodyChars: number; readonly supportsThread: boolean } {
  if (spec.id === "x") {
    return {
      maxBodyChars: xOptions?.tier === "premium" ? X_PREMIUM_MAX_CHARS : spec.maxBodyChars,
      supportsThread: xOptions?.format === "thread",
    };
  }
  return { maxBodyChars: spec.maxBodyChars, supportsThread: spec.supportsThread };
}

export function isNearCharLimit(length: number, maxChars: number): boolean {
  return maxChars > 0 && length >= maxChars * 0.9;
}

export function findMissingHashtags(text: string, tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const raw of tags) {
    const clean = raw.replace(/^#+/u, "").replace(/\s+/gu, "").trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    const pattern = new RegExp(`#${escapeRegExp(clean)}(?![\\p{L}\\p{N}_])`, "iu");
    if (!pattern.test(text)) missing.push(clean);
  }
  return missing;
}

function appendMissingHashtags(text: string, tags: readonly string[]): string {
  const missing = findMissingHashtags(text, tags).map((tag) => `#${tag}`);
  if (missing.length === 0) return text;
  const trimmed = text.trimEnd();
  return trimmed ? `${trimmed}\n\n${missing.join(" ")}` : missing.join(" ");
}

export function resolvePlatformPostText(
  spec: Pick<PlatformDestinationSpec, "id">,
  text: string,
  tags: readonly string[],
  segmentIndex = 0,
): string {
  return spec.id === "x" && segmentIndex === 0 ? appendMissingHashtags(text, tags) : text;
}

export function measurePlatformTextLength(text: string, spec: PlatformDestinationSpec): number {
  let working = text;
  let total = 0;
  if (spec.urlWeight !== null) {
    const weight = spec.urlWeight;
    working = text.replace(BARE_URL_RE, () => {
      total += weight;
      return "";
    });
  }
  for (const ch of working) {
    total += spec.weightedCjk && CJK_RE.test(ch) ? 2 : 1;
  }
  return total;
}
