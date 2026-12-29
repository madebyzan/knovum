import { uniqBy } from "es-toolkit";

import type { PublishThreadSegment } from "../../../shared/contracts/generated/spaces/PublishThreadSegment";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "./destinations/catalog";
import { truncateCodePoints, type PlatformDestinationSpec } from "./destinations/destination-spec";
import { inlineRasterizedMermaidDiagrams } from "./diagram-staging";
import { compilePlatformPlainText, extractPlatformInitialBody } from "./formatting/platform-content";
import { sanitizeKnovumMarkdownForPublish } from "./formatting/publish-markdown";
import { DEFAULT_RICH_ARTICLE_THEME_ID, type RichArticleThemeId } from "./formatting/themes";
import {
  hasStructuredSectionHeader,
  parseStructuredSocialPost,
  splitIntoThreadSegments,
} from "./formatting/thread-splitter";
import { collectApprovedSourceAssets, type SourceInclusionState } from "./source-inclusion";

export function isVideoAsset(asset: Pick<StagedPublishAsset, "kind" | "mimeType">): boolean {
  return asset.kind === "video" || asset.mimeType.startsWith("video/");
}

export interface PlatformDraftState {
  platformId: SocialPlatformId;
  title: string;
  subtitle: string;
  digest: string;
  bodyMarkdown: string;
  threadItems: PublishThreadSegment[];
  tags: string[];
  themeId: RichArticleThemeId;
  extraMediaAssets: StagedPublishAsset[];
  assetOrder: string[];
  excludedAssetIds: string[];
  coverAssetId: string | null;
  subreddit: string;
  scheduledAt: number | null;
  userEdited: boolean;
  bodyEdited: boolean;
  generating: boolean;
  lastError: string | null;
}

function formatSourceBlock(item: SourceInclusionState, includeHeading: boolean): string {
  const parts: string[] = [];
  if (item.includeOwnNotes && item.node.ownText.trim()) parts.push(item.node.ownText.trim());
  if (item.includeQuotes && item.node.quotedExcerpts.length > 0) {
    const quoteBlocks = item.node.quotedExcerpts.map((q) => (q.includes("\n") ? q : `> ${q}`));
    parts.push(quoteBlocks.join("\n\n"));
  }
  if (parts.length === 0) return "";
  if (includeHeading && item.node.title) parts.unshift(`## ${item.node.title}`);
  return parts.join("\n\n");
}

function resolveRasterizedSource(
  sources: readonly SourceInclusionState[],
  shouldRasterize: boolean,
  diagramAssets?: ReadonlyMap<string, StagedPublishAsset>,
): { markdown: string; assets: StagedPublishAsset[] } {
  const combined = sanitizeKnovumMarkdownForPublish(
    sources
      .map((item) => formatSourceBlock(item, sources.length > 1))
      .filter(Boolean)
      .join("\n\n"),
  );
  if (!shouldRasterize || !diagramAssets?.size) return { markdown: combined, assets: [] };
  return inlineRasterizedMermaidDiagrams(combined, diagramAssets);
}

function buildInitialDigest(plain: string, supportsDigest: boolean, maxDigestChars: number): string {
  return supportsDigest ? truncateCodePoints(plain.replace(/\s+/gu, " ").trim(), maxDigestChars || 110) : "";
}

export function createInitialPlatformDraft(
  platformId: SocialPlatformId,
  sources: readonly SourceInclusionState[],
  diagramAssets?: ReadonlyMap<string, StagedPublishAsset>,
): PlatformDraftState {
  const spec = getPlatformSpec(platformId);
  const sourceTitle = sources[0]?.node.title ?? "";
  const title = spec.supportsTitle ? sourceTitle : "";
  const rasterized = resolveRasterizedSource(
    sources,
    spec.capabilities.diagrams === "rasterize",
    diagramAssets,
  );
  const bodyMarkdown = extractPlatformInitialBody(rasterized.markdown, spec);
  const plain =
    spec.richFormat === "plain_text" ? bodyMarkdown : compilePlatformPlainText(rasterized.markdown, spec);

  return {
    platformId,
    title,
    subtitle: "",
    digest: buildInitialDigest(plain, spec.supportsDigest, spec.maxDigestChars),
    bodyMarkdown,
    threadItems: spec.supportsThread ? splitIntoThreadSegments(plain || sourceTitle) : [],
    tags: [],
    themeId: DEFAULT_RICH_ARTICLE_THEME_ID,
    extraMediaAssets: [...rasterized.assets],
    assetOrder: [],
    excludedAssetIds: [],
    coverAssetId: null,
    subreddit: "",
    scheduledAt: null,
    userEdited: false,
    bodyEdited: false,
    generating: false,
    lastError: null,
  };
}

/** Refreshes source-derived content in place while preserving user tags, schedule, and media order. */
export function syncDraftContentFromSources(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
  diagramAssets?: ReadonlyMap<string, StagedPublishAsset>,
): void {
  const fresh = createInitialPlatformDraft(draft.platformId, sources, diagramAssets);
  const manualExtras = draft.extraMediaAssets.filter((asset) => asset.kind !== "rendered_card");
  draft.title = fresh.title;
  draft.digest = fresh.digest;
  draft.bodyMarkdown = fresh.bodyMarkdown;
  draft.threadItems = fresh.threadItems;
  draft.extraMediaAssets = uniqBy([...manualExtras, ...fresh.extraMediaAssets], (a) => a.assetId);
}

function applyParsedTextFields(
  draft: PlatformDraftState,
  parsed: ReturnType<typeof parseStructuredSocialPost>,
): void {
  const spec = getPlatformSpec(draft.platformId);
  if (parsed.title && spec.supportsTitle) draft.title = parsed.title;
  if (parsed.subtitle) draft.subtitle = parsed.subtitle;
  if (parsed.digest && spec.supportsDigest) draft.digest = parsed.digest;
  if (parsed.bodyMarkdown) draft.bodyMarkdown = extractPlatformInitialBody(parsed.bodyMarkdown, spec);
}

export function applyStreamingPreviewToDraft(draft: PlatformDraftState, partialOutput: string): void {
  if (!hasStructuredSectionHeader(partialOutput)) return;
  applyParsedTextFields(draft, parseStructuredSocialPost(partialOutput));
}

export function applyGeneratedTextToDraft(draft: PlatformDraftState, rawOutput: string): void {
  const parsed = parseStructuredSocialPost(rawOutput);
  const spec = getPlatformSpec(draft.platformId);
  applyParsedTextFields(draft, parsed);
  if (parsed.tags.length > 0) draft.tags = spec.maxTags > 0 ? parsed.tags.slice(0, spec.maxTags) : [];
  if (spec.supportsThread) {
    draft.threadItems =
      parsed.threadTexts.length > 0
        ? parsed.threadTexts.map((text, idx) => ({ id: `seg-${idx + 1}`, text, assetIds: [] }))
        : splitIntoThreadSegments(compilePlatformPlainText(draft.bodyMarkdown, spec));
  }
  draft.userEdited = true;
  draft.bodyEdited = true;
}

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
  return applyPlatformMediaPolicy(
    listOrderedVisibleAssets(draft, sources),
    getPlatformSpec(draft.platformId),
  );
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
  priorVisible: readonly StagedPublishAsset[],
  hasIncomingVideo: boolean,
): string[] {
  if (!hasIncomingVideo) return priorVisible.map((a) => a.assetId);
  const removed = new Set(priorVisible.filter(isVideoAsset).map((a) => a.assetId));
  for (const id of removed) removeAssetFromDraft(draft, id);
  return priorVisible.map((a) => a.assetId).filter((id) => !removed.has(id));
}

export function mergeStagedLocalMediaIntoDraft(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
  staged: readonly StagedPublishAsset[],
): void {
  const spec = getPlatformSpec(draft.platformId);
  const incomingVideos = spec.mediaMode === "images_only" ? [] : staged.filter(isVideoAsset).slice(0, 1);
  const incomingImages = staged.filter((asset) => !isVideoAsset(asset));
  const accepted = [...incomingVideos, ...incomingImages];
  if (accepted.length === 0) return;

  const priorVisible = listOrderedVisibleAssets(draft, sources);
  const preservedIds = stripPriorVideos(draft, priorVisible, incomingVideos.length > 0);
  draft.extraMediaAssets = uniqBy([...draft.extraMediaAssets, ...accepted], (a) => a.assetId);
  const newVideoIds = incomingVideos.map((a) => a.assetId);
  const newImageIds = incomingImages.map((a) => a.assetId);
  const prioritizeCover =
    incomingImages.length > 0 &&
    (spec.mediaMode === "video_required" || incomingVideos.length > 0 || priorVisible.some(isVideoAsset));
  if (prioritizeCover) {
    draft.assetOrder = [...newVideoIds, ...newImageIds, ...preservedIds];
    draft.coverAssetId = newImageIds[0]!;
  } else if (newVideoIds.length > 0 || draft.assetOrder.length > 0) {
    draft.assetOrder = [...newVideoIds, ...preservedIds, ...newImageIds];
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
  const fromIdx = ids.indexOf(fromAssetId);
  const toIdx = ids.indexOf(toAssetId);
  if (fromIdx < 0 || toIdx < 0) return;
  const [moved] = ids.splice(fromIdx, 1);
  ids.splice(toIdx, 0, moved!);
  draft.assetOrder = ids;
  const firstImage = ids.find((id) => !isVideoAsset(compiled.find((a) => a.assetId === id)!));
  draft.coverAssetId = firstImage ?? null;
  draft.userEdited = true;
}
