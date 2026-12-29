import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { PlatformDestinationSpec, PlatformRegion } from "./destination-spec";
import { bilibiliSpec } from "./platforms/bilibili";
import { csdnSpec } from "./platforms/csdn";
import { douyinSpec } from "./platforms/douyin";
import { instagramSpec } from "./platforms/instagram";
import { juejinSpec } from "./platforms/juejin";
import { linkedinSpec } from "./platforms/linkedin";
import { redditSpec } from "./platforms/reddit";
import { wechatChannelsSpec } from "./platforms/wechat-channels";
import { wechatOfficialSpec } from "./platforms/wechat-official";
import { xSpec } from "./platforms/x";
import { xiaohongshuSpec } from "./platforms/xiaohongshu";
import { youtubeSpec } from "./platforms/youtube";
import { zhihuSpec } from "./platforms/zhihu";

export const SOCIAL_PLATFORM_CATALOG: readonly PlatformDestinationSpec[] = [
  xSpec,
  linkedinSpec,
  redditSpec,
  youtubeSpec,
  instagramSpec,
  wechatOfficialSpec,
  xiaohongshuSpec,
  zhihuSpec,
  juejinSpec,
  csdnSpec,
  bilibiliSpec,
  douyinSpec,
  wechatChannelsSpec,
];

const PLATFORM_BY_ID = new Map<SocialPlatformId, PlatformDestinationSpec>(
  SOCIAL_PLATFORM_CATALOG.map((spec) => [spec.id, spec]),
);

export function getPlatformSpec(platformId: SocialPlatformId): PlatformDestinationSpec {
  return PLATFORM_BY_ID.get(platformId) ?? SOCIAL_PLATFORM_CATALOG[0]!;
}

export function listPlatformsByRegion(region: PlatformRegion): PlatformDestinationSpec[] {
  return SOCIAL_PLATFORM_CATALOG.filter((spec) => spec.region === region);
}

const PLATFORM_HOST_MATCHERS = SOCIAL_PLATFORM_CATALOG.flatMap((spec) => {
  try {
    const hostname = new URL(spec.composeUrl).hostname.toLowerCase();
    const parts = hostname.split(".");
    const sharedThirdLevel = hostname.endsWith(".qq.com");
    const rootDomain = sharedThirdLevel || parts.length <= 2 ? hostname : parts.slice(-2).join(".");
    return [{ id: spec.id, hostname, rootDomain, exactOnly: sharedThirdLevel }];
  } catch {
    return [];
  }
});

export function resolvePlatformIdFromUrl(rawUrl: string): SocialPlatformId | undefined {
  let hostname: string;
  try {
    hostname = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  const exact = PLATFORM_HOST_MATCHERS.find((entry) => entry.hostname === hostname);
  if (exact) return exact.id;
  const matched = PLATFORM_HOST_MATCHERS.find(
    (entry) =>
      !entry.exactOnly && (hostname === entry.rootDomain || hostname.endsWith(`.${entry.rootDomain}`)),
  );
  return matched?.id;
}
