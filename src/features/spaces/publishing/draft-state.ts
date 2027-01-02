import { uniqBy } from "es-toolkit";

import type { PublishThreadSegment } from "../../../shared/contracts/generated/spaces/PublishThreadSegment";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "./destinations/catalog";
import {
  effectivePlatformLimits,
  truncateCodePoints,
  type XAccountTier,
  type XPostFormat,
} from "./destinations/destination-spec";
import { inlineRasterizedMermaidDiagrams } from "./diagram-staging";
import { compilePlatformPlainText, extractPlatformInitialBody } from "./formatting/platform-content";
import { sanitizeKnovumMarkdownForPublish } from "./formatting/publish-markdown";
import { DEFAULT_RICH_ARTICLE_THEME_ID, type RichArticleThemeId } from "./formatting/themes";
import { splitIntoThreadSegments } from "./formatting/thread-splitter";
import type { SourceInclusionState } from "./source-inclusion";

export function isVideoAsset(asset: Pick<StagedPublishAsset, "kind" | "mimeType">): boolean {
  return asset.kind === "video" || asset.mimeType.startsWith("video/");
}

export type PublishGenerationPhase = "idle" | "thinking" | "streaming";

export interface PlatformDraftState {
  platformId: SocialPlatformId;
  xAccountTier: XAccountTier;
  xPostFormat: XPostFormat;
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
  aiGenerated: boolean;
  generating: boolean;
  generationPhase: PublishGenerationPhase;
  lastError: string | null;
}

export interface InitialDraftOptions {
  readonly xAccountTier?: XAccountTier;
  readonly xPostFormat?: XPostFormat;
}

function formatSourceBlock(item: SourceInclusionState, includeHeading: boolean): string {
  const parts: string[] = [];
  if (item.includeOwnNotes && item.node.ownText.trim()) parts.push(item.node.ownText.trim());
  if (item.includeQuotes && item.node.quotedExcerpts.length > 0) {
    parts.push(item.node.quotedExcerpts.map((q) => (q.includes("\n") ? q : `> ${q}`)).join("\n\n"));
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
  const raw = sources.map((item) => formatSourceBlock(item, sources.length > 1)).filter(Boolean);
  const combined = sanitizeKnovumMarkdownForPublish(raw.join("\n\n"));
  if (!shouldRasterize || !diagramAssets?.size) return { markdown: combined, assets: [] };
  return inlineRasterizedMermaidDiagrams(combined, diagramAssets);
}

function buildInitialDigest(plain: string, supportsDigest: boolean, maxDigestChars: number): string {
  return supportsDigest ? truncateCodePoints(plain.replace(/\s+/gu, " ").trim(), maxDigestChars || 110) : "";
}

function buildInitialThreadItems(
  supportsThread: boolean,
  seedText: string,
  maxWeightedChars: number,
): PublishThreadSegment[] {
  if (!supportsThread) return [];
  return splitIntoThreadSegments(seedText, { maxWeightedChars, includeNumbering: false });
}

export function createInitialPlatformDraft(
  platformId: SocialPlatformId,
  sources: readonly SourceInclusionState[],
  diagramAssets?: ReadonlyMap<string, StagedPublishAsset>,
  options?: InitialDraftOptions,
): PlatformDraftState {
  const spec = getPlatformSpec(platformId);
  const sourceTitle = sources[0]?.node.title ?? "";
  const rasterized = resolveRasterizedSource(
    sources,
    spec.capabilities.diagrams === "rasterize",
    diagramAssets,
  );
  const bodyMarkdown = extractPlatformInitialBody(rasterized.markdown, spec);
  const plain =
    spec.richFormat === "plain_text" ? bodyMarkdown : compilePlatformPlainText(rasterized.markdown, spec);
  const xAccountTier: XAccountTier = options?.xAccountTier ?? "standard";
  const xPostFormat: XPostFormat = options?.xPostFormat ?? "single";
  const effective = effectivePlatformLimits(spec, { tier: xAccountTier, format: xPostFormat });

  return {
    platformId,
    xAccountTier,
    xPostFormat,
    title: spec.supportsTitle ? sourceTitle : "",
    subtitle: "",
    digest: buildInitialDigest(plain, spec.supportsDigest, spec.maxDigestChars),
    bodyMarkdown,
    threadItems: buildInitialThreadItems(
      effective.supportsThread,
      plain || sourceTitle,
      effective.maxBodyChars,
    ),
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
    aiGenerated: false,
    generating: false,
    generationPhase: "idle",
    lastError: null,
  };
}

/** Refreshes source-derived content in place while preserving user tags, schedule, X format, and media order. */
export function syncDraftContentFromSources(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
  diagramAssets?: ReadonlyMap<string, StagedPublishAsset>,
): void {
  const fresh = createInitialPlatformDraft(draft.platformId, sources, diagramAssets, {
    xAccountTier: draft.xAccountTier,
    xPostFormat: draft.xPostFormat,
  });
  const manualExtras = draft.extraMediaAssets.filter((asset) => asset.kind !== "rendered_card");
  Object.assign(draft, {
    title: fresh.title,
    digest: fresh.digest,
    bodyMarkdown: fresh.bodyMarkdown,
    threadItems: fresh.threadItems,
    extraMediaAssets: uniqBy([...manualExtras, ...fresh.extraMediaAssets], (a) => a.assetId),
  });
}

export function applyDraftPatch(draft: PlatformDraftState, patch: Partial<PlatformDraftState>): void {
  Object.assign(draft, patch);
  draft.userEdited = true;
  if ("title" in patch || "digest" in patch || "bodyMarkdown" in patch || "threadItems" in patch) {
    draft.bodyEdited = true;
  }
}

export function addDraftTag(draft: PlatformDraftState, tag: string): void {
  if (draft.tags.includes(tag)) return;
  draft.tags = [...draft.tags, tag];
  draft.userEdited = true;
}

export function removeDraftTag(draft: PlatformDraftState, tag: string): void {
  draft.tags = draft.tags.filter((item) => item !== tag);
  draft.userEdited = true;
}

export function applyScheduleIfSupported(draft: PlatformDraftState, epochMs: number | null): void {
  const constraint = getPlatformSpec(draft.platformId).scheduleConstraint;
  if (!constraint) return;
  if (
    epochMs !== null &&
    constraint.singlePostOnly &&
    draft.xPostFormat === "thread" &&
    draft.threadItems.length > 1
  ) {
    return;
  }
  Object.assign(draft, { scheduledAt: epochMs, userEdited: true });
}
