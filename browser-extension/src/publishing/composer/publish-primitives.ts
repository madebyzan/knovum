import {
  type AdapterAsset,
  type AdapterJob,
  normalizeUniqueTags,
  resolveCoverImageAsset,
} from "./adapter-contract";

export interface SelectedPublishMedia {
  readonly video: AdapterAsset | null;
  readonly images: readonly AdapterAsset[];
  readonly media: readonly AdapterAsset[];
}

export function selectPublishMedia(
  assets: readonly AdapterAsset[],
  opts: { maxImages: number },
): SelectedPublishMedia {
  const localAssets = assets.filter((asset) => Boolean(asset.localPath));
  const video = localAssets.find((asset) => asset.mimeType.startsWith("video/")) ?? null;
  const images = localAssets
    .filter((asset) => asset.mimeType.startsWith("image/"))
    .slice(0, Math.max(0, opts.maxImages));
  return {
    video,
    images,
    media: video ? [video] : images,
  };
}

export interface OrientationCovers {
  readonly horizontal: AdapterAsset | null;
  readonly vertical: AdapterAsset | null;
}

export function splitOrientationCovers(
  job: AdapterJob,
  opts?: { preferVerticalFallback?: boolean },
): OrientationCovers {
  const covers = job.assets.filter(
    (asset) => asset.mimeType.startsWith("image/") && Boolean(asset.localPath),
  );
  const primary = resolveCoverImageAsset(job);
  const horizontalMatch = covers.find((asset) => (asset.width ?? 0) > (asset.height ?? 0)) ?? null;
  const verticalMatch = covers.find((asset) => (asset.height ?? 0) > (asset.width ?? 0)) ?? null;
  if (opts?.preferVerticalFallback) {
    return {
      horizontal: horizontalMatch,
      vertical: verticalMatch ?? primary,
    };
  }
  return {
    horizontal: horizontalMatch ?? primary,
    vertical: verticalMatch,
  };
}

export function appendHashtags(text: string, tags: readonly string[], maxTags: number): string {
  const cleanTags = normalizeUniqueTags(tags, maxTags);
  const trimmed = text.trim();
  if (cleanTags.length === 0) return trimmed;
  const tagsLine = cleanTags.map((tag) => `#${tag}`).join(" ");
  return trimmed ? `${trimmed}\n\n${tagsLine}` : tagsLine;
}

export function primaryModalField(digest: string, cover: unknown): "digest" | "cover" | "tags" {
  return digest ? "digest" : cover ? "cover" : "tags";
}
