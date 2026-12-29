import type { SocialPostSourceFragment } from "../../../shared/contracts/generated/ai/SocialPostSourceFragment";
import type { PublishRecordSource } from "../../../shared/contracts/generated/spaces/PublishRecordSource";
import type { PublishSourceCitation } from "../../../shared/contracts/generated/spaces/PublishSourceCitation";
import type { PublishSourceNode } from "../../../shared/contracts/generated/spaces/PublishSourceNode";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";

export interface SourceInclusionState {
  node: PublishSourceNode;
  includeOwnNotes: boolean;
  includeQuotes: boolean;
  includeLinkedEvidence: boolean;
  includeAssets: boolean;
  includeCitations: boolean;
}

export function createSourceInclusion(node: PublishSourceNode): SourceInclusionState {
  return {
    node,
    includeOwnNotes: true,
    includeQuotes: true,
    // Privacy-first invariant: linked evidence stays OFF until opt-in; explicitly selected node media starts ON.
    includeLinkedEvidence: false,
    includeAssets: true,
    includeCitations: true,
  };
}

export function collectApprovedSourceAssets(sources: readonly SourceInclusionState[]): StagedPublishAsset[] {
  const assets: StagedPublishAsset[] = [];
  for (const item of sources) {
    if (!item.includeAssets) continue;
    for (const asset of item.node.assets) {
      assets.push({
        assetId: asset.assetId,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        width: asset.width,
        height: asset.height,
        durationSeconds: asset.durationSeconds,
        thumbnailPath: asset.thumbnailPath,
        byteSize: asset.byteSize,
        assetPath: asset.assetPath,
        kind: asset.kind,
        faststartOk: null,
      });
    }
  }
  return assets;
}

export function collectVerifiedCitations(
  sources: readonly SourceInclusionState[],
  globalIncludeCitations: boolean,
): PublishSourceCitation[] {
  if (!globalIncludeCitations) return [];
  const seen = new Set<string>();
  const citations: PublishSourceCitation[] = [];
  for (const item of sources) {
    if (!item.includeCitations) continue;
    for (const cite of item.node.citations) {
      const key = `${cite.label}|${cite.url ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      citations.push(cite);
    }
  }
  return citations;
}

export function isMediaMetadataOnlySource(node: PublishSourceNode): boolean {
  const isMediaKind = node.kind === "video" || node.kind === "audio" || node.kind === "image";
  return isMediaKind && !node.ownText.trim() && node.quotedExcerpts.length === 0;
}

function padTwo(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDurationClock(totalSeconds: number): string {
  const secs = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  return hours > 0 ? `${hours}:${padTwo(mins)}:${padTwo(rem)}` : `${mins}:${padTwo(rem)}`;
}

function formatAssetMetadataLine(asset: PublishSourceNode["assets"][number]): string {
  const details: string[] = [asset.kind, asset.fileName];
  if (asset.durationSeconds != null && asset.durationSeconds > 0) {
    details.push(`duration ${formatDurationClock(asset.durationSeconds)}`);
  }
  if (asset.width && asset.height) {
    details.push(`${asset.width}x${asset.height}`);
  }
  return `- Attachment: ${details.join(" · ")}`;
}

function hasTextKnowledge(node: PublishSourceNode): boolean {
  return node.ownText.trim().length > 0 || node.quotedExcerpts.length > 0;
}

function buildMediaMetadataFragment(
  item: SourceInclusionState,
  citations: SocialPostSourceFragment["citations"],
): SocialPostSourceFragment | null {
  if (hasTextKnowledge(item.node)) return null;
  const assetList = item.includeAssets ? item.node.assets : [];
  const title = item.node.title.trim();
  const canUseTitle = title.length > 0 && (item.node.assets.length === 0 || item.includeAssets);
  if (assetList.length === 0 && !canUseTitle) return null;

  const lines = ["[MEDIA_METADATA_ONLY]", `Kind: ${item.node.kind}`];
  if (title) lines.push(`Title: ${title}`);
  for (const asset of assetList) lines.push(formatAssetMetadataLine(asset));
  return {
    nodeId: item.node.nodeId,
    title: item.node.title,
    authorKind: "quoted_source",
    content: lines.join("\n"),
    citations,
  };
}

function mapSourceCitations(item: SourceInclusionState): SocialPostSourceFragment["citations"] {
  if (!item.includeCitations) return [];
  return item.node.citations.map((c) => ({
    label: c.label,
    ...(c.url ? { url: c.url } : {}),
  }));
}

function pushLinkedEvidenceFragments(
  item: SourceInclusionState,
  fragments: SocialPostSourceFragment[],
): void {
  if (!item.includeLinkedEvidence) return;
  for (const linked of item.node.linkedNodes) {
    if (!linked.excerpt.trim()) continue;
    fragments.push({
      nodeId: linked.nodeId,
      title: linked.title,
      authorKind: "linked_evidence",
      content: linked.excerpt,
      citations: [],
    });
  }
}

function pushNodeFragments(item: SourceInclusionState, fragments: SocialPostSourceFragment[]): void {
  const citations = mapSourceCitations(item);
  const startCount = fragments.length;
  if (item.includeOwnNotes && item.node.ownText.trim()) {
    fragments.push({
      nodeId: item.node.nodeId,
      title: item.node.title,
      authorKind: "user_note",
      content: item.node.ownText.trim(),
      citations,
    });
  }
  if (item.includeQuotes && item.node.quotedExcerpts.length > 0) {
    fragments.push({
      nodeId: item.node.nodeId,
      title: item.node.title,
      authorKind: "quoted_source",
      content: item.node.quotedExcerpts.join("\n\n"),
      citations,
    });
  }
  pushLinkedEvidenceFragments(item, fragments);
  if (fragments.length === startCount) {
    const metadataOnly = buildMediaMetadataFragment(item, citations);
    if (metadataOnly) fragments.push(metadataOnly);
  }
}

export function buildAiSourceFragments(sources: readonly SourceInclusionState[]): SocialPostSourceFragment[] {
  const fragments: SocialPostSourceFragment[] = [];
  for (const item of sources) pushNodeFragments(item, fragments);
  return fragments;
}

function pickVisualFromAssets(
  assets: readonly Pick<StagedPublishAsset, "kind" | "assetPath" | "thumbnailPath">[],
): string | undefined {
  for (const asset of assets) {
    if ((asset.kind === "image" || asset.kind === "rendered_card") && asset.assetPath) {
      return asset.assetPath;
    }
  }
  for (const asset of assets) {
    if (asset.kind === "video" && asset.thumbnailPath) return asset.thumbnailPath;
  }
  return undefined;
}

export function pickPrimaryVisualAssetPath(
  sources: readonly SourceInclusionState[],
  extraAssets: readonly StagedPublishAsset[] = [],
): string | undefined {
  const sourceAssets = sources.flatMap((item) => (item.includeAssets ? item.node.assets : []));
  return pickVisualFromAssets(sourceAssets) ?? pickVisualFromAssets(extraAssets);
}

export function reorderSourceItems(
  sources: readonly SourceInclusionState[],
  fromIndex: number,
  toIndex: number,
): SourceInclusionState[] | null {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return null;
  const list = [...sources];
  const [moved] = list.splice(fromIndex, 1);
  if (!moved) return null;
  list.splice(toIndex, 0, moved);
  return list;
}

export function mergeCollectedSources(
  current: readonly SourceInclusionState[],
  collected: readonly PublishSourceNode[],
): SourceInclusionState[] | null {
  const existingIds = new Set(current.map((s) => s.node.nodeId));
  const fresh = collected.filter((node) => !existingIds.has(node.nodeId));
  return fresh.length > 0 ? [...current, ...fresh.map(createSourceInclusion)] : null;
}

export function buildRecordSources(sources: readonly SourceInclusionState[]): PublishRecordSource[] {
  return sources.map((item, idx) => ({
    nodeId: item.node.nodeId,
    sortOrder: idx,
    sourceKind: item.node.kind,
    sourceTitle: item.node.title,
    includedEvidence: item.includeLinkedEvidence,
    includedAssets: item.includeAssets,
    includedCitations: item.includeCitations,
    sourceUpdatedAt: null,
    hasSourceDrift: false,
  }));
}
