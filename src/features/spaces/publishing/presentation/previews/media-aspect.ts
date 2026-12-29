import { ref } from "vue";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { SocialPlatformId } from "../../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";

export function resolveVideoPosterUrl(
  video: StagedPublishAsset | null | undefined,
  cover?: StagedPublishAsset | null | undefined,
): string | undefined {
  if (cover) return toDesktopAssetUrl(cover.assetPath);
  if (video?.thumbnailPath) return toDesktopAssetUrl(video.thumbnailPath);
  return undefined;
}

export function isLandscapeAsset(
  asset: Pick<StagedPublishAsset, "width" | "height"> | null | undefined,
): boolean {
  return Boolean(asset?.width && asset?.height && asset.width > asset.height);
}

interface PlatformMediaAspectPolicy {
  readonly minRatio: number;
  readonly maxRatio: number;
  readonly fallbackRatio: number;
  readonly coverMinRatio?: number;
  readonly coverMaxRatio?: number;
}

/**
 * Single source of truth for media aspect-ratio clamping across all 13 social platforms.
 * Ensures previews faithfully reflect how each platform renders portrait, square, and landscape media
 * without distorting images or awkwardly cropping wide scenes.
 */
const PLATFORM_MEDIA_ASPECT_POLICY: Record<SocialPlatformId, PlatformMediaAspectPolicy> = {
  xiaohongshu: {
    minRatio: 3 / 4,
    maxRatio: 16 / 9,
    fallbackRatio: 4 / 3,
    coverMinRatio: 3 / 4,
    coverMaxRatio: 4 / 3,
  },
  instagram: { minRatio: 4 / 5, maxRatio: 1.91, fallbackRatio: 1 },
  wechat_official: { minRatio: 2.35, maxRatio: 2.35, fallbackRatio: 2.35 },
  zhihu: { minRatio: 16 / 9, maxRatio: 16 / 9, fallbackRatio: 16 / 9 },
  juejin: { minRatio: 16 / 9, maxRatio: 16 / 9, fallbackRatio: 16 / 9 },
  csdn: { minRatio: 16 / 9, maxRatio: 16 / 9, fallbackRatio: 16 / 9 },
  bilibili: { minRatio: 16 / 9, maxRatio: 16 / 9, fallbackRatio: 16 / 9 },
  youtube: { minRatio: 16 / 9, maxRatio: 16 / 9, fallbackRatio: 16 / 9 },
  douyin: { minRatio: 9 / 16, maxRatio: 9 / 16, fallbackRatio: 9 / 16 },
  wechat_channels: { minRatio: 9 / 16, maxRatio: 9 / 16, fallbackRatio: 9 / 16 },
  x: { minRatio: 3 / 4, maxRatio: 16 / 9, fallbackRatio: 16 / 9 },
  linkedin: { minRatio: 4 / 5, maxRatio: 1.91, fallbackRatio: 16 / 9 },
  reddit: { minRatio: 3 / 4, maxRatio: 16 / 9, fallbackRatio: 16 / 9 },
};

function clampPlatformAspect(
  platformId: SocialPlatformId,
  naturalRatio: number | null,
  mode: "detail" | "cover" = "detail",
): number {
  const policy = PLATFORM_MEDIA_ASPECT_POLICY[platformId];
  const min = mode === "cover" ? (policy.coverMinRatio ?? policy.minRatio) : policy.minRatio;
  const max = mode === "cover" ? (policy.coverMaxRatio ?? policy.maxRatio) : policy.maxRatio;
  if (!naturalRatio || !Number.isFinite(naturalRatio) || naturalRatio <= 0) {
    return Math.min(max, Math.max(min, policy.fallbackRatio));
  }
  return Math.min(max, Math.max(min, naturalRatio));
}

export function useAdaptiveImageRatio() {
  const loadedRatios = ref<Record<string, number>>({});

  function recordImageLoad(key: string, event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    if (loadedRatios.value[key] !== ratio) {
      loadedRatios.value = { ...loadedRatios.value, [key]: ratio };
    }
  }

  function resolveAspectStyle(
    platformId: SocialPlatformId,
    key: string,
    meta?: { width?: number | null; height?: number | null; mode?: "detail" | "cover" },
  ): Record<string, string> {
    const fromMeta = meta?.width && meta?.height && meta.height > 0 ? meta.width / meta.height : null;
    const natural = loadedRatios.value[key] ?? fromMeta;
    const clamped = clampPlatformAspect(platformId, natural, meta?.mode ?? "detail");
    return { aspectRatio: clamped.toFixed(4) };
  }

  return { recordImageLoad, resolveAspectStyle };
}
