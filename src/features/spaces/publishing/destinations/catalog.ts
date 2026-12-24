import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { PlatformDestinationSpec, PlatformRegion } from "./destination-spec";
import { csdnSpec } from "./platforms/csdn";
import { juejinSpec } from "./platforms/juejin";
import { linkedinSpec } from "./platforms/linkedin";
import { redditSpec } from "./platforms/reddit";
import { wechatOfficialSpec } from "./platforms/wechat-official";
import { xSpec } from "./platforms/x";
import { xiaohongshuSpec } from "./platforms/xiaohongshu";
import { youtubeSpec } from "./platforms/youtube";
import { zhihuSpec } from "./platforms/zhihu";

export const SOCIAL_PLATFORM_CATALOG: readonly PlatformDestinationSpec[] = [
  wechatOfficialSpec,
  xiaohongshuSpec,
  zhihuSpec,
  juejinSpec,
  csdnSpec,
  xSpec,
  linkedinSpec,
  redditSpec,
  youtubeSpec,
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
