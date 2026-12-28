import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";

export type PlatformRegion = "china" | "international";
type PlatformArchetype = "long_article" | "visual_cards" | "short_thread";
type PlatformRichFormat = "inline_html" | "markdown" | "plain_text";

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
  readonly supportsCards: boolean;
  readonly supportsSubreddit: boolean;
  readonly supportsVideo: boolean;
  readonly scheduleConstraint: PlatformScheduleConstraint | null;
  readonly maxTitleChars: number;
  readonly maxDigestChars: number;
  readonly maxBodyChars: number;
  readonly maxTags: number;
  readonly maxImages: number;
  readonly maxImageBytes: number;
  readonly maxVideoBytes: number;
  readonly recommendedRatios: readonly string[];
  readonly weightedCjk: boolean;
  readonly urlWeight: number | null;
  readonly composeUrl: string;
  readonly buildWebIntentUrl?:
    | ((payload: { title: string; plainText: string; subreddit?: string }) => string)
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
  supportsCards?: boolean;
  supportsSubreddit?: boolean;
  supportsVideo?: boolean;
  scheduleConstraint?: PlatformScheduleConstraint | null;
  maxTitleChars?: number;
  maxDigestChars?: number;
  maxBodyChars: number;
  maxTags: number;
  maxImages: number;
  maxImageBytes: number;
  maxVideoBytes?: number;
  recommendedRatios: readonly string[];
  weightedCjk?: boolean;
  urlWeight?: number | null;
  composeUrl: string;
  buildWebIntentUrl?: PlatformDestinationSpec["buildWebIntentUrl"];
  promptGuide: string;
}

export function defineDestinationSpec(input: DestinationSpecInput): PlatformDestinationSpec {
  return {
    supportsTitle: false,
    supportsDigest: false,
    supportsThread: false,
    supportsCards: false,
    supportsSubreddit: false,
    supportsVideo: false,
    scheduleConstraint: null,
    maxTitleChars: 0,
    maxDigestChars: 0,
    maxVideoBytes: 0,
    weightedCjk: false,
    urlWeight: null,
    ...input,
  };
}

const URL_RE = /https?:\/\/\S+/gu;
const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/u;

export function measurePlatformTextLength(text: string, spec: PlatformDestinationSpec): number {
  let working = text;
  let total = 0;
  if (spec.urlWeight !== null) {
    working = text.replace(URL_RE, () => {
      total += spec.urlWeight ?? 23;
      return "";
    });
  }
  for (const ch of working) {
    total += spec.weightedCjk && CJK_RE.test(ch) ? 2 : 1;
  }
  return total;
}
