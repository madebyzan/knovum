import { uniqBy } from "es-toolkit";

import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "./destinations/catalog";
import type { PlatformDestinationSpec } from "./destinations/destination-spec";
import { isVideoAsset, type PlatformDraftState } from "./draft-state";
import { collectApprovedSourceAssets, type SourceInclusionState } from "./source-inclusion";

function listOrderedVisibleAssets(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
): StagedPublishAsset[] {
  const excluded = new Set(draft.excludedAssetIds);
  const visible = uniqBy(
    [...collectApprovedSourceAssets(sources), ...draft.extraMediaAssets],
    (asset) => asset.assetId,
  ).filter((asset) => !excluded.has(asset.assetId));
  if (draft.assetOrder.length === 0) return visible;
  const orderMap = new Map(draft.assetOrder.map((id, idx) => [id, idx]));
  const rank = (id: string) => orderMap.get(id) ?? Number.MAX_SAFE_INTEGER;
  return visible.toSorted((a, b) => rank(a.assetId) - rank(b.assetId));
}

function applyPlatformMediaPolicy(
  ordered: readonly StagedPublishAsset[],
  spec: PlatformDestinationSpec,
): StagedPublishAsset[] {
  const images = ordered.filter((asset) => !isVideoAsset(asset));
  if (spec.mediaMode === "images_only") return images;
  const primaryVideo = ordered.find(isVideoAsset);
  if (spec.mediaMode === "video_required") {
    const covers = images.slice(0, spec.maxVideoCovers);
    return primaryVideo ? [primaryVideo, ...covers] : covers;
  }
  if (!primaryVideo) return images;
  return spec.mediaMode === "video_or_images"
    ? [primaryVideo]
    : [primaryVideo, ...images.slice(0, spec.maxVideoCovers)];
}

export function compileDraftAssets(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
): StagedPublishAsset[] {
  const ordered = listOrderedVisibleAssets(draft, sources);
  return applyPlatformMediaPolicy(ordered, getPlatformSpec(draft.platformId));
}

export function removeAssetFromDraft(draft: PlatformDraftState, assetId: string): void {
  const wasExtra = draft.extraMediaAssets.some((a) => a.assetId === assetId);
  draft.extraMediaAssets = draft.extraMediaAssets.filter((a) => a.assetId !== assetId);
  draft.assetOrder = draft.assetOrder.filter((id) => id !== assetId);
  if (draft.coverAssetId === assetId) draft.coverAssetId = null;
  if (!wasExtra && !draft.excludedAssetIds.includes(assetId)) draft.excludedAssetIds.push(assetId);
  draft.userEdited = true;
}

function stripPriorVideos(
  draft: PlatformDraftState,
  prior: readonly StagedPublishAsset[],
  hasIncomingVideo: boolean,
): string[] {
  if (!hasIncomingVideo) return prior.map((a) => a.assetId);
  const removed = new Set(prior.filter(isVideoAsset).map((a) => a.assetId));
  for (const id of removed) removeAssetFromDraft(draft, id);
  return prior.map((a) => a.assetId).filter((id) => !removed.has(id));
}

function isReplaceableManualCover(draft: PlatformDraftState, asset: StagedPublishAsset): boolean {
  const isManualExtra = draft.extraMediaAssets.some(
    (extra) => extra.assetId === asset.assetId && extra.kind !== "rendered_card",
  );
  if (!isManualExtra) return false;
  return !draft.bodyMarkdown.includes(asset.assetPath) && !draft.bodyMarkdown.includes(asset.fileName);
}

function dropReplacedArticleCover(
  draft: PlatformDraftState,
  prior: readonly StagedPublishAsset[],
  spec: PlatformDestinationSpec,
  incomingImageCount: number,
): readonly StagedPublishAsset[] {
  if (spec.mediaMode !== "images_only" || incomingImageCount !== 1) return prior;
  const currentCover = prior.find((asset) => !isVideoAsset(asset));
  if (!currentCover || !isReplaceableManualCover(draft, currentCover)) return prior;
  removeAssetFromDraft(draft, currentCover.assetId);
  return prior.filter((asset) => asset.assetId !== currentCover.assetId);
}

function shouldPromoteImagesToCover(
  spec: PlatformDestinationSpec,
  hasIncomingVideo: boolean,
  remainingPrior: readonly StagedPublishAsset[],
): boolean {
  return (
    spec.mediaMode === "images_only" ||
    spec.mediaMode === "video_required" ||
    hasIncomingVideo ||
    remainingPrior.some(isVideoAsset)
  );
}

export function mergeStagedLocalMediaIntoDraft(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
  staged: readonly StagedPublishAsset[],
): void {
  const spec = getPlatformSpec(draft.platformId);
  const videos = spec.mediaMode === "images_only" ? [] : staged.filter(isVideoAsset).slice(0, 1);
  const images = staged.filter((asset) => !isVideoAsset(asset));
  if (videos.length === 0 && images.length === 0) return;

  const visiblePrior = listOrderedVisibleAssets(draft, sources);
  const remainingPrior = dropReplacedArticleCover(draft, visiblePrior, spec, images.length);
  const preservedIds = stripPriorVideos(draft, remainingPrior, videos.length > 0);
  draft.extraMediaAssets = uniqBy([...draft.extraMediaAssets, ...videos, ...images], (a) => a.assetId);
  const videoIds = videos.map((a) => a.assetId);
  const imageIds = images.map((a) => a.assetId);
  if (images.length > 0 && shouldPromoteImagesToCover(spec, videos.length > 0, remainingPrior)) {
    draft.assetOrder = [...videoIds, ...imageIds, ...preservedIds];
    draft.coverAssetId = imageIds[0]!;
  } else if (videoIds.length > 0 || draft.assetOrder.length > 0) {
    draft.assetOrder = [...videoIds, ...preservedIds, ...imageIds];
  }
  draft.userEdited = true;
}

export function reorderDraftAssetOrder(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
  fromAssetId: string,
  toAssetId: string,
): void {
  if (fromAssetId === toAssetId) return;
  const compiled = compileDraftAssets(draft, sources);
  const ids = compiled.map((a) => a.assetId);
  const [fromIdx, toIdx] = [ids.indexOf(fromAssetId), ids.indexOf(toAssetId)];
  if (fromIdx < 0 || toIdx < 0) return;
  ids.splice(toIdx, 0, ids.splice(fromIdx, 1)[0]!);
  draft.assetOrder = ids;
  draft.coverAssetId = ids.find((id) => !isVideoAsset(compiled.find((a) => a.assetId === id)!)) ?? null;
  draft.userEdited = true;
}
