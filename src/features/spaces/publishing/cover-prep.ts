import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { isVideoAsset } from "./draft-state";
import { preparePublishCover } from "./publish-ipc";

const TARGET_RATIO_VALUES: Record<"2.35:1" | "16:9" | "4:3" | "3:4", number> = {
  "2.35:1": 2.35,
  "16:9": 16 / 9,
  "4:3": 4 / 3,
  "3:4": 3 / 4,
};

function requiredCoverAspect(
  platformId: SocialPlatformId,
  hasVideo: boolean,
): "2.35:1" | "16:9" | "4:3" | "3:4" | null {
  if (platformId === "bilibili") return "4:3";
  if (platformId === "youtube" && hasVideo) return "16:9";
  if (platformId === "wechat_official") return "2.35:1";
  if ((platformId === "xiaohongshu" || platformId === "wechat_channels") && hasVideo) return "3:4";
  return null;
}

function matchesAspect(asset: StagedPublishAsset, aspect: keyof typeof TARGET_RATIO_VALUES): boolean {
  if (!asset.width || !asset.height) return false;
  const actual = asset.width / asset.height;
  const target = TARGET_RATIO_VALUES[aspect];
  return Math.abs(actual - target) / target <= 0.08;
}

/**
 * Automatically generates a platform-compliant cover variant (e.g. 16:9 blurred pillarbox for
 * YouTube, 4:3 for Bilibili, 2.35:1 for WeChat Official, 3:4 for Xiaohongshu/Channels video)
 * when the cover image's aspect ratio does not match the platform requirement.
 */
export async function prepareCoverAssetsForPlatform(
  platformId: SocialPlatformId,
  assets: readonly StagedPublishAsset[],
): Promise<StagedPublishAsset[]> {
  const hasVideo = assets.some(isVideoAsset);
  const aspect = requiredCoverAspect(platformId, hasVideo);
  if (!aspect) return [...assets];
  const coverIdx = assets.findIndex((a) => !isVideoAsset(a));
  if (coverIdx < 0) return [...assets];
  const cover = assets[coverIdx]!;
  if (matchesAspect(cover, aspect)) return [...assets];
  try {
    const rendered = await preparePublishCover({ sourceAssetPath: cover.assetPath, aspect });
    const next = [...assets];
    next[coverIdx] = rendered;
    return next;
  } catch {
    return [...assets];
  }
}
