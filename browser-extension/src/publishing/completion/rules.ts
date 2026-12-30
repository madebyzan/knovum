import type { AdapterPlatformId } from "../composer/adapter-contract";

export type PublishUrlSignal =
  | { readonly kind: "direct_post"; readonly externalUrl: string }
  | { readonly kind: "verify_account" }
  | { readonly kind: "dedicated_success" };

interface PlatformCompletionRule {
  readonly directPostPatterns: readonly RegExp[];
  readonly dedicatedSuccessPatterns?: readonly RegExp[];
  readonly verifyAccountPatterns?: readonly RegExp[];
  readonly normalizeDirectUrl?: (url: string, match: RegExpExecArray) => string;
}

function stripQueryAndHash(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url;
  }
}

const COMPLETION_RULES: Partial<Record<AdapterPlatformId, PlatformCompletionRule>> = {
  juejin: {
    directPostPatterns: [/^https:\/\/juejin\.cn\/post\/(\d+)/iu],
    dedicatedSuccessPatterns: [/^https:\/\/juejin\.cn\/published(?:[/?#]|$)/iu],
    verifyAccountPatterns: [/^https:\/\/juejin\.cn\/creator\/content\/article\/essays(?:[/?#]|$)/iu],
    normalizeDirectUrl: (_url, match) => `https://juejin.cn/post/${match[1]}`,
  },
  zhihu: {
    directPostPatterns: [
      /^https:\/\/zhuanlan\.zhihu\.com\/p\/(\d+)/iu,
      /^https:\/\/www\.zhihu\.com\/zvideo\/(\d+)/iu,
    ],
    verifyAccountPatterns: [/^https:\/\/www\.zhihu\.com\/creator\/manage\/creation\/article(?:[/?#]|$)/iu],
    normalizeDirectUrl: (url) => stripQueryAndHash(url),
  },
  csdn: {
    directPostPatterns: [/^https:\/\/blog\.csdn\.net\/[^/?#]+\/article\/details\/(\d+)/iu],
    dedicatedSuccessPatterns: [/^https:\/\/mp\.csdn\.net\/mp_blog\/creation\/success(?:[/?#]|$)/iu],
    verifyAccountPatterns: [/^https:\/\/mp\.csdn\.net\/mp_blog\/manage\/article(?:[/?#]|$)/iu],
    normalizeDirectUrl: (url) => stripQueryAndHash(url),
  },
  wechat_official: {
    directPostPatterns: [/^https:\/\/mp\.weixin\.qq\.com\/s(?:\/|\?)/iu],
    verifyAccountPatterns: [/^https:\/\/mp\.weixin\.qq\.com\/cgi-bin\/appmsgpublish/iu],
  },
  xiaohongshu: {
    directPostPatterns: [
      /^https:\/\/www\.xiaohongshu\.com\/(?:explore|discovery\/item)\/([0-9a-f]{16,32})/iu,
    ],
    dedicatedSuccessPatterns: [/^https:\/\/creator\.xiaohongshu\.com\/publish\/success(?:[/?#]|$)/iu],
    verifyAccountPatterns: [/^https:\/\/creator\.xiaohongshu\.com\/new\/note-manager(?:[/?#]|$)/iu],
    normalizeDirectUrl: (url) => stripQueryAndHash(url),
  },
  bilibili: {
    directPostPatterns: [/^https:\/\/www\.bilibili\.com\/video\/(BV[0-9A-Za-z]+)/iu],
    verifyAccountPatterns: [
      /^https:\/\/member\.bilibili\.com\/platform\/upload-manager\/article(?:[/?#]|$)/iu,
    ],
    normalizeDirectUrl: (_url, match) => `https://www.bilibili.com/video/${match[1]}`,
  },
  douyin: {
    directPostPatterns: [/^https:\/\/www\.douyin\.com\/video\/(\d+)/iu],
    verifyAccountPatterns: [/^https:\/\/creator\.douyin\.com\/creator-micro\/content\/manage(?:[/?#]|$)/iu],
    normalizeDirectUrl: (_url, match) => `https://www.douyin.com/video/${match[1]}`,
  },
  wechat_channels: {
    directPostPatterns: [],
    verifyAccountPatterns: [/^https:\/\/channels\.weixin\.qq\.com\/platform\/post\/list(?:[/?#]|$)/iu],
  },
  x: {
    directPostPatterns: [/^https:\/\/(?:x|twitter)\.com\/[^/?#]+\/status\/(\d+)/iu],
    verifyAccountPatterns: [/^https:\/\/(?:x|twitter)\.com\/home(?:[/?#]|$)/iu],
    normalizeDirectUrl: (url) => stripQueryAndHash(url),
  },
  reddit: {
    directPostPatterns: [/^https:\/\/(?:www\.|old\.)?reddit\.com\/r\/[^/?#]+\/comments\/([a-z0-9]+)/iu],
    verifyAccountPatterns: [
      /^https:\/\/(?:www\.|old\.)?reddit\.com\/user\/[^/?#]+(?:\/submitted)?(?:[/?#]|$)/iu,
    ],
    normalizeDirectUrl: (url) => stripQueryAndHash(url),
  },
  youtube: {
    directPostPatterns: [
      /^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{8,16})/iu,
      /^https:\/\/www\.youtube\.com\/shorts\/([A-Za-z0-9_-]{8,16})/iu,
      /^https:\/\/youtu\.be\/([A-Za-z0-9_-]{8,16})/iu,
    ],
    verifyAccountPatterns: [
      /^https:\/\/studio\.youtube\.com\/channel\/[^/?#]+\/videos(?!\/upload(?:[/?#]|$))(?:[/?#]|$)(?!.*[?&]d=ud(?:&|$))/iu,
    ],
    normalizeDirectUrl: (_url, match) => `https://www.youtube.com/watch?v=${match[1]}`,
  },
  instagram: {
    directPostPatterns: [/^https:\/\/www\.instagram\.com\/(?:p|reel)\/([A-Za-z0-9_-]+)/iu],
    normalizeDirectUrl: (url) => stripQueryAndHash(url),
  },
  linkedin: {
    directPostPatterns: [
      /^https:\/\/www\.linkedin\.com\/feed\/update\/(urn:li:[^/?#]+)/iu,
      /^https:\/\/www\.linkedin\.com\/posts\/[^/?#]+/iu,
    ],
    normalizeDirectUrl: (url) => stripQueryAndHash(url),
  },
};

function matchDirectPostUrl(rule: PlatformCompletionRule, cleanUrl: string): PublishUrlSignal | null {
  for (const pattern of rule.directPostPatterns) {
    const match = pattern.exec(cleanUrl);
    if (match) {
      return {
        kind: "direct_post",
        externalUrl: rule.normalizeDirectUrl ? rule.normalizeDirectUrl(cleanUrl, match) : cleanUrl,
      };
    }
  }
  return null;
}

export function classifyPostPublishUrl(
  platformId: AdapterPlatformId,
  url: string,
  initialUrl?: string,
): PublishUrlSignal | null {
  const cleanUrl = url.trim();
  if (!cleanUrl || (initialUrl && cleanUrl === initialUrl.trim())) return null;
  const rule = COMPLETION_RULES[platformId];
  if (!rule) return null;

  const direct = matchDirectPostUrl(rule, cleanUrl);
  if (direct) return direct;
  if (rule.dedicatedSuccessPatterns?.some((pattern) => pattern.test(cleanUrl))) {
    return { kind: "dedicated_success" };
  }
  if (rule.verifyAccountPatterns?.some((pattern) => pattern.test(cleanUrl))) {
    return { kind: "verify_account" };
  }
  return null;
}

export function resolveTargetPublishStatus(
  signal: PublishUrlSignal,
  scheduledAt: number | null | undefined,
  nowMs: number,
): "published" | "scheduled" {
  if (signal.kind === "direct_post") return "published";
  if (typeof scheduledAt === "number" && scheduledAt > nowMs + 60_000) {
    return "scheduled";
  }
  return "published";
}
