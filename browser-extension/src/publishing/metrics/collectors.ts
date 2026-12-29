import {
  csdnCollector,
  juejinCollector,
  wechatOfficialCollector,
  zhihuCollector,
} from "./collectors-china-articles";
import {
  bilibiliCollector,
  douyinCollector,
  wechatChannelsCollector,
  xiaohongshuCollector,
} from "./collectors-china-video";
import { linkedinCollector, redditCollector } from "./collectors-community";
import { instagramCollector, youtubeCollector } from "./collectors-global";
import { xCollector } from "./collectors-x";
import type { PlatformMetricsCollector } from "./types";

const COLLECTORS = new Map<string, PlatformMetricsCollector>(
  [
    bilibiliCollector,
    xiaohongshuCollector,
    douyinCollector,
    wechatChannelsCollector,
    youtubeCollector,
    juejinCollector,
    csdnCollector,
    zhihuCollector,
    wechatOfficialCollector,
    xCollector,
    instagramCollector,
    redditCollector,
    linkedinCollector,
  ].map((c) => [c.platformId, c]),
);

export function getMetricsCollector(platformId: string): PlatformMetricsCollector | undefined {
  return COLLECTORS.get(platformId);
}
