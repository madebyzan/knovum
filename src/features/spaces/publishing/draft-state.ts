import type { PublishDispatchPayload } from "../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { PublishThreadSegment } from "../../../shared/contracts/generated/spaces/PublishThreadSegment";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import {
  buildInitialCardSlides,
  type VisualCardAspectId,
  type VisualCardTemplateId,
} from "./cards/card-templates";
import { getPlatformSpec } from "./destinations/catalog";
import { markdownToCleanPlainText } from "./formatting/plain-text";
import { appendMarkdownCitations, renderStyledPublishHtml } from "./formatting/rich-html";
import {
  DEFAULT_RICH_ARTICLE_THEME_ID,
  type RichArticleCalloutLabels,
  type RichArticleThemeId,
} from "./formatting/themes";
import {
  parseStructuredSocialPost,
  splitIntoThreadSegments,
  type ParsedCardSlideDraft,
} from "./formatting/thread-splitter";
import {
  collectApprovedSourceAssets,
  collectVerifiedCitations,
  type SourceInclusionState,
} from "./source-inclusion";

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
  cardTemplateId: VisualCardTemplateId;
  cardAspect: VisualCardAspectId;
  cardSlides: ParsedCardSlideDraft[];
  stagedCardAssets: StagedPublishAsset[];
  extraMediaAssets: StagedPublishAsset[];
  excludedAssetIds: string[];
  coverAssetId: string | null;
  subreddit: string;
  scheduledAt: number | null;
  userEdited: boolean;
  generating: boolean;
  lastError: string | null;
}

function formatSourceBlock(item: SourceInclusionState, includeHeading: boolean): string {
  const parts: string[] = [];
  if (includeHeading && item.node.title) parts.push(`## ${item.node.title}`);
  if (item.includeOwnNotes && item.node.ownText.trim()) parts.push(item.node.ownText.trim());
  if (item.includeQuotes && item.node.quotedExcerpts.length > 0) {
    const quoteBlocks = item.node.quotedExcerpts.map((q) => (q.includes("\n") ? q : `> ${q}`));
    parts.push(quoteBlocks.join("\n\n"));
  }
  return parts.join("\n\n");
}

function defaultCardAspectFor(platformId: SocialPlatformId): VisualCardAspectId {
  return platformId === "xiaohongshu" ? "3:4" : "16:9";
}

export function createInitialPlatformDraft(
  platformId: SocialPlatformId,
  sources: readonly SourceInclusionState[],
): PlatformDraftState {
  const spec = getPlatformSpec(platformId);
  const title = sources[0]?.node.title ?? "";
  const rawMarkdown = sources
    .map((item) => formatSourceBlock(item, sources.length > 1))
    .filter(Boolean)
    .join("\n\n");
  const plain = markdownToCleanPlainText(rawMarkdown);
  const bodyMarkdown = spec.richFormat === "plain_text" ? plain : rawMarkdown;
  const hasRealMedia = sources.some((s) => s.node.assets.length > 0);

  return {
    platformId,
    title,
    subtitle: "",
    digest: plain.slice(0, 110),
    bodyMarkdown,
    threadItems: spec.supportsThread ? splitIntoThreadSegments(plain || title) : [],
    tags: [],
    themeId: DEFAULT_RICH_ARTICLE_THEME_ID,
    cardTemplateId: "minimal-paper",
    cardAspect: defaultCardAspectFor(platformId),
    cardSlides:
      spec.supportsCards && !hasRealMedia && plain.length > 0
        ? buildInitialCardSlides(title, rawMarkdown, title || "Knovum")
        : [],
    stagedCardAssets: [],
    extraMediaAssets: [],
    excludedAssetIds: [],
    coverAssetId: null,
    subreddit: "",
    scheduledAt: null,
    userEdited: false,
    generating: false,
    lastError: null,
  };
}

export function applyGeneratedTextToDraft(draft: PlatformDraftState, rawOutput: string): void {
  const parsed = parseStructuredSocialPost(rawOutput);
  const spec = getPlatformSpec(draft.platformId);
  if (parsed.title) draft.title = parsed.title;
  if (parsed.subtitle) draft.subtitle = parsed.subtitle;
  if (parsed.digest) draft.digest = parsed.digest;
  if (parsed.bodyMarkdown) draft.bodyMarkdown = parsed.bodyMarkdown;
  if (parsed.tags.length > 0) draft.tags = parsed.tags.slice(0, Math.max(spec.maxTags, 10));
  if (spec.supportsThread) {
    draft.threadItems =
      parsed.threadTexts.length > 0
        ? parsed.threadTexts.map((text, idx) => ({ id: `seg-${idx + 1}`, text, assetIds: [] }))
        : splitIntoThreadSegments(markdownToCleanPlainText(draft.bodyMarkdown));
  }
  if (spec.supportsCards && parsed.cardSlides.length > 0) {
    draft.cardSlides = parsed.cardSlides;
    draft.stagedCardAssets = [];
  }
  draft.userEdited = true;
}

export function compileDraftAssets(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
): StagedPublishAsset[] {
  const excluded = new Set(draft.excludedAssetIds);
  const all = [...collectApprovedSourceAssets(sources), ...draft.extraMediaAssets, ...draft.stagedCardAssets];
  return all.filter((asset) => !excluded.has(asset.assetId));
}

export function buildDispatchPayload(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
  options: {
    includeCitations: boolean;
    citationsHeading: string;
    calloutLabels?: RichArticleCalloutLabels | undefined;
  },
): PublishDispatchPayload {
  const citations = collectVerifiedCitations(sources, options.includeCitations);
  const assets = compileDraftAssets(draft, sources);
  const bodyMarkdown = appendMarkdownCitations(draft.bodyMarkdown, citations, options.citationsHeading);
  const bodyHtml = renderStyledPublishHtml({
    markdown: draft.bodyMarkdown,
    themeId: draft.themeId,
    citations,
    citationsHeading: options.citationsHeading,
    ...(options.calloutLabels ? { calloutLabels: options.calloutLabels } : {}),
    assets,
  });
  const plainText = markdownToCleanPlainText(draft.bodyMarkdown, citations);

  return {
    title: draft.title.trim(),
    subtitle: draft.subtitle.trim() || null,
    digest: draft.digest.trim() || null,
    bodyMarkdown,
    bodyHtml,
    plainText,
    threadItems: draft.threadItems,
    tags: draft.tags,
    citations,
    themeId: draft.themeId,
    coverAssetId: draft.coverAssetId ?? assets[0]?.assetId ?? null,
    subreddit: draft.subreddit.trim() || null,
    scheduledAt: draft.scheduledAt,
    postMode: null,
    assetIds: assets.map((asset) => asset.assetId),
  };
}
