import type { PlatformMetricsCollector } from "./metrics-contract";
import { bilibiliCollector } from "./platforms/bilibili";
import { csdnCollector } from "./platforms/csdn";
import { douyinCollector } from "./platforms/douyin";
import { instagramCollector } from "./platforms/instagram";
import { juejinCollector } from "./platforms/juejin";
import { linkedinCollector } from "./platforms/linkedin";
import { redditCollector } from "./platforms/reddit";
import { wechatChannelsCollector } from "./platforms/wechat-channels";
import { wechatOfficialCollector } from "./platforms/wechat-official";
import { xCollector } from "./platforms/x";
import { xiaohongshuCollector } from "./platforms/xiaohongshu";
import { youtubeCollector } from "./platforms/youtube";
import { zhihuCollector } from "./platforms/zhihu";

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
