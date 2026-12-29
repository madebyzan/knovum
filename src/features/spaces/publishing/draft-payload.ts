import type { PublishDispatchPayload } from "../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "./destinations/catalog";
import { effectivePlatformLimits } from "./destinations/destination-spec";
import { compileDraftAssets } from "./draft-media";
import { isVideoAsset, type PlatformDraftState } from "./draft-state";
import { compilePlatformMarkdown, compilePlatformPlainText } from "./formatting/platform-content";
import { renderStyledPublishHtml } from "./formatting/rich-html";
import type { RichArticleCalloutLabels } from "./formatting/themes";
import { collectVerifiedCitations, type SourceInclusionState } from "./source-inclusion";

export interface PayloadBuildOptions {
  includeCitations: boolean;
  citationsHeading: string;
  calloutLabels?: RichArticleCalloutLabels | undefined;
  precompiledAssets?: readonly StagedPublishAsset[];
}

function resolveCoverAssetId(
  preferredId: string | null,
  assets: readonly ReturnType<typeof compileDraftAssets>[number][],
): string | null {
  const imageAssets = assets.filter((asset) => !isVideoAsset(asset));
  if (preferredId && imageAssets.some((asset) => asset.assetId === preferredId)) return preferredId;
  return imageAssets[0]?.assetId ?? null;
}

function buildPayloadCore(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
  options: PayloadBuildOptions,
  includeHtml: boolean,
): PublishDispatchPayload {
  const spec = getPlatformSpec(draft.platformId);
  const citations = collectVerifiedCitations(sources, options.includeCitations);
  const assets = options.precompiledAssets ?? compileDraftAssets(draft, sources);
  const bodyMarkdown = compilePlatformMarkdown(draft.bodyMarkdown, spec, citations, options.citationsHeading);
  const bodyHtml =
    includeHtml && spec.richFormat !== "plain_text"
      ? renderStyledPublishHtml({
          markdown: draft.bodyMarkdown,
          themeId: draft.themeId,
          citations,
          citationsHeading: options.citationsHeading,
          ...(options.calloutLabels ? { calloutLabels: options.calloutLabels } : {}),
          assets,
          capabilities: spec.capabilities,
        })
      : "";
  const plainText = compilePlatformPlainText(draft.bodyMarkdown, spec, citations);

  const effective = effectivePlatformLimits(spec, {
    tier: draft.xAccountTier,
    format: draft.xPostFormat,
  });

  return {
    title: spec.supportsTitle ? draft.title.trim() : "",
    subtitle: draft.subtitle.trim() || null,
    digest: draft.digest.trim() || null,
    bodyMarkdown,
    bodyHtml,
    plainText,
    threadItems: effective.supportsThread ? draft.threadItems : [],
    tags: draft.tags,
    citations,
    themeId: draft.themeId,
    coverAssetId: resolveCoverAssetId(draft.coverAssetId, assets),
    subreddit: draft.subreddit.trim() || null,
    scheduledAt: draft.scheduledAt,
    postMode: null,
    assetIds: assets.map((asset) => asset.assetId),
  };
}

/** Lightweight payload for live validation (skips MarkdownIt + DOMPurify HTML rendering). */
export function buildValidationPayload(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
  options: PayloadBuildOptions,
): PublishDispatchPayload {
  return buildPayloadCore(draft, sources, options, false);
}

export function buildDispatchPayload(
  draft: PlatformDraftState,
  sources: readonly SourceInclusionState[],
  options: PayloadBuildOptions,
): PublishDispatchPayload {
  return buildPayloadCore(draft, sources, options, true);
}
