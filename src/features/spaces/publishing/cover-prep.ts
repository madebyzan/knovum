import { logDesktopWarn } from "../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../foundation/errors/error-format";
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

export interface PreparedCoverResult {
  assets: StagedPublishAsset[];
  coverAssetId: string | null;
}

/**
 * Generates a platform-compliant cover variant (16:9 for YouTube, 4:3 for Bilibili, 2.35:1 for
 * WeChat Official, 3:4 for Xiaohongshu/Channels video) when the chosen cover does not match.
 * On WeChat Official, appends the rendered cover instead of replacing the source image in-place so
 * inline `<img data-knovum-asset-id="...">` references in article HTML still resolve to CDN uploads.
 */
function findTargetCoverIndex(
  assets: readonly StagedPublishAsset[],
  preferredCoverAssetId?: string | null,
): number {
  if (preferredCoverAssetId) {
    const idx = assets.findIndex((a) => !isVideoAsset(a) && a.assetId === preferredCoverAssetId);
    if (idx >= 0) return idx;
  }
  return assets.findIndex((a) => !isVideoAsset(a));
}

export async function prepareCoverAssetsForPlatform(
  platformId: SocialPlatformId,
  assets: readonly StagedPublishAsset[],
  preferredCoverAssetId?: string | null,
): Promise<PreparedCoverResult> {
  const hasVideo = assets.some(isVideoAsset);
  const resolvedIdx = findTargetCoverIndex(assets, preferredCoverAssetId);
  const cover = resolvedIdx >= 0 ? assets[resolvedIdx]! : null;
  const fallbackCoverId = cover?.assetId ?? null;
  const aspect = requiredCoverAspect(platformId, hasVideo);
  if (!aspect || !cover || matchesAspect(cover, aspect)) {
    return { assets: [...assets], coverAssetId: fallbackCoverId };
  }
  try {
    const rendered = await preparePublishCover({ sourceAssetPath: cover.assetPath, aspect });
    if (platformId === "wechat_official") {
      return { assets: [...assets, rendered], coverAssetId: rendered.assetId };
    }
    const next = [...assets];
    next[resolvedIdx] = rendered;
    return { assets: next, coverAssetId: rendered.assetId };
  } catch (caught) {
    void logDesktopWarn(
      `Failed to prepare ${aspect} cover for ${platformId}, falling back to original image: ${formatErrorDiagnostic(caught)}`,
    );
    return { assets: [...assets], coverAssetId: fallbackCoverId };
  }
}
