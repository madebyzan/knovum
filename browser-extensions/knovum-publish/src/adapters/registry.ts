import type { AdapterPlatformId, PlatformDomAdapter } from "./adapter-contract";
import { csdnAdapter } from "./platforms/csdn";
import { juejinAdapter } from "./platforms/juejin";
import { linkedinAdapter } from "./platforms/linkedin";
import { redditAdapter } from "./platforms/reddit";
import { wechatOfficialAdapter } from "./platforms/wechat-official";
import { xAdapter } from "./platforms/x";
import { xiaohongshuAdapter } from "./platforms/xiaohongshu";
import { youtubeAdapter } from "./platforms/youtube";
import { zhihuAdapter } from "./platforms/zhihu";

const REGISTERED_ADAPTERS: readonly PlatformDomAdapter[] = [
  wechatOfficialAdapter,
  xiaohongshuAdapter,
  zhihuAdapter,
  juejinAdapter,
  csdnAdapter,
  xAdapter,
  linkedinAdapter,
  redditAdapter,
  youtubeAdapter,
];

const ADAPTER_BY_ID = new Map<AdapterPlatformId, PlatformDomAdapter>(
  REGISTERED_ADAPTERS.map((adapter) => [adapter.platformId, adapter]),
);

export function getPlatformDomAdapter(platformId: AdapterPlatformId): PlatformDomAdapter | undefined {
  return ADAPTER_BY_ID.get(platformId);
}
