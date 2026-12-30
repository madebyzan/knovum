import type { AdapterPlatformId, PlatformAdapter } from "../composer/adapter-contract";
import { bilibiliAdapter } from "./platforms/bilibili";
import { csdnAdapter } from "./platforms/csdn";
import { douyinAdapter } from "./platforms/douyin";
import { instagramAdapter } from "./platforms/instagram";
import { juejinAdapter } from "./platforms/juejin";
import { linkedinAdapter } from "./platforms/linkedin";
import { redditAdapter } from "./platforms/reddit";
import { wechatChannelsAdapter } from "./platforms/wechat-channels";
import { wechatOfficialAdapter } from "./platforms/wechat-official";
import { xAdapter } from "./platforms/x";
import { xiaohongshuAdapter } from "./platforms/xiaohongshu";
import { youtubeAdapter } from "./platforms/youtube";
import { zhihuAdapter } from "./platforms/zhihu";

export const ALL_PLATFORM_ADAPTERS: readonly PlatformAdapter[] = [
  wechatOfficialAdapter,
  xiaohongshuAdapter,
  zhihuAdapter,
  juejinAdapter,
  csdnAdapter,
  bilibiliAdapter,
  douyinAdapter,
  wechatChannelsAdapter,
  xAdapter,
  linkedinAdapter,
  redditAdapter,
  youtubeAdapter,
  instagramAdapter,
];

const ADAPTER_MAP = new Map<AdapterPlatformId, PlatformAdapter>(
  ALL_PLATFORM_ADAPTERS.map((adapter) => [adapter.id, adapter]),
);

export function getPlatformAdapter(platformId: AdapterPlatformId): PlatformAdapter | undefined {
  return ADAPTER_MAP.get(platformId);
}
