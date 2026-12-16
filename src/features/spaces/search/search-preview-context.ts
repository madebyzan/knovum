import { formatDurationMs } from "../../../foundation/media/format-duration";
import { spaceCanvasOverviewSource, spaceNodePreviewSource } from "../assets/node-preview-source";
import { knowledgeLocationLabel } from "../model/knowledge/location-label";
import { matchLocatorFor } from "../model/knowledge/match-locator";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceNodePayload } from "../model/nodes/node-payload";
import type { SpaceRelation } from "../model/relations/relation";
import type { StructureNode } from "../model/structure/schema/structure";
import { sanitizeSearchText } from "./highlighted-snippet";
import type { KnowledgeSearchItem, StructureSearchMatch, UnifiedSearchMatch } from "./search-match";

const MAX_EXCERPT_CHARS = 520;

export interface SearchSpaceSnapshot {
  readonly nodeById: ReadonlyMap<string, SpaceCanvasNode>;
  readonly thumbnailByNodeId: ReadonlyMap<string, string>;
  readonly relationCountByNodeId: ReadonlyMap<string, number>;
  readonly structure: readonly StructureNode[];
}

export interface SearchNodePreview {
  readonly previewImageSrc: string;
  readonly subtitle: string | null;
  readonly excerpt: string | null;
  readonly isCodeExcerpt: boolean;
  readonly dimensionsLabel: string | null;
  readonly durationLabel: string | null;
  readonly languageLabel: string | null;
  readonly relationCount: number;
  readonly objectTypeLabel: string | null;
}

export interface SearchStructurePreview {
  readonly memberCount: number;
  readonly sampleTitles: readonly string[];
}

export interface SearchPreviewTarget {
  readonly match: UnifiedSearchMatch;
  readonly siblingHits: readonly KnowledgeSearchItem[];
  readonly nodePreview: SearchNodePreview | null;
  readonly structurePreview: SearchStructurePreview | null;
}

export interface SearchDefaultNodePreview {
  readonly node: SpaceCanvasNode;
  readonly nodePreview: SearchNodePreview;
}

export function buildSearchSpaceSnapshot(
  nodes: readonly SpaceCanvasNode[],
  relations: readonly SpaceRelation[],
  structure: readonly StructureNode[],
): SearchSpaceSnapshot {
  const nodeById = new Map<string, SpaceCanvasNode>();
  const thumbnailByNodeId = new Map<string, string>();
  for (const node of nodes) {
    nodeById.set(node.id, node);
    const thumbnail = spaceCanvasOverviewSource(node.data);
    if (thumbnail) thumbnailByNodeId.set(node.id, thumbnail);
  }
  const relationCountByNodeId = new Map<string, number>();
  for (const relation of relations) {
    relationCountByNodeId.set(relation.sourceId, (relationCountByNodeId.get(relation.sourceId) ?? 0) + 1);
    relationCountByNodeId.set(relation.targetId, (relationCountByNodeId.get(relation.targetId) ?? 0) + 1);
  }
  return { nodeById, thumbnailByNodeId, relationCountByNodeId, structure };
}

function trimExcerpt(raw: string | undefined, preserveRaw = false): string | null {
  if (!raw) return null;
  const cleaned = preserveRaw ? raw.trim() : sanitizeSearchText(raw, { preserveNewlines: true });
  if (!cleaned) return null;
  return cleaned.length > MAX_EXCERPT_CHARS ? `${cleaned.slice(0, MAX_EXCERPT_CHARS).trimEnd()}…` : cleaned;
}

function resolveNodeSubtitle(data: SpaceNodePayload): string | null {
  if ("fileName" in data && data.fileName) return data.fileName;
  if ("siteName" in data && data.siteName) return data.siteName;
  if ("url" in data && data.url) return data.url;
  return null;
}

function resolveVisualExcerpt(data: SpaceNodePayload): string | null {
  if (data.kind !== "image" && data.kind !== "video") return null;
  return trimExcerpt(data.visualKnowledge?.description || data.visualKnowledge?.detectedText);
}

function resolveDocumentExcerpt(data: SpaceNodePayload): string | null {
  if (data.kind === "website") return trimExcerpt(data.description || data.contentPreview);
  if (data.kind === "file") return trimExcerpt(data.previewText || data.extractedText);
  if (data.kind === "code") return trimExcerpt(data.previewText, true);
  if (data.kind === "object") return trimExcerpt(data.summary);
  return null;
}

function resolveNodeExcerpt(data: SpaceNodePayload): string | null {
  if (data.kind === "note" || data.kind === "text") return trimExcerpt(data.plainText);
  if (data.kind === "markdown") return trimExcerpt(data.text);
  return resolveDocumentExcerpt(data) ?? resolveVisualExcerpt(data);
}

function resolveNodeDimensions(data: SpaceNodePayload): string | null {
  if (!("intrinsicWidth" in data) || !data.intrinsicWidth || !data.intrinsicHeight) return null;
  return `${data.intrinsicWidth} × ${data.intrinsicHeight}`;
}

function resolveNodeDuration(data: SpaceNodePayload): string | null {
  if (!("durationSeconds" in data) || !data.durationSeconds) return null;
  return formatDurationMs(data.durationSeconds * 1000);
}

export function resolveSearchNodePreview(
  node: SpaceCanvasNode | undefined,
  relationCount: number,
): SearchNodePreview | null {
  if (!node) return null;
  const previewImageSrc = spaceNodePreviewSource(node.data) || spaceCanvasOverviewSource(node.data);
  return {
    previewImageSrc,
    subtitle: resolveNodeSubtitle(node.data),
    excerpt: resolveNodeExcerpt(node.data),
    isCodeExcerpt: node.data.kind === "code",
    dimensionsLabel: resolveNodeDimensions(node.data),
    durationLabel: resolveNodeDuration(node.data),
    languageLabel: node.data.kind === "code" ? node.data.previewLanguage : null,
    relationCount,
    objectTypeLabel: node.data.kind === "object" ? node.data.objectTypeId : null,
  };
}

export function resolveSearchStructurePreview(
  match: StructureSearchMatch,
  snapshot: SearchSpaceSnapshot | undefined,
): SearchStructurePreview | null {
  if (!snapshot) return null;
  const targetParentId = match.structureNodeId;
  const directChildren = snapshot.structure.filter((item) => item.parentId === targetParentId);
  if (directChildren.length === 0) {
    return snapshot.structure.some((item) => item.id === targetParentId)
      ? { memberCount: 0, sampleTitles: [] }
      : null;
  }
  const sampleTitles: string[] = [];
  for (const child of directChildren) {
    if (sampleTitles.length >= 5) break;
    const title = child.kind === "content" ? snapshot.nodeById.get(child.nodeId)?.data.title : child.title;
    if (title) sampleTitles.push(title);
  }
  return { memberCount: directChildren.length, sampleTitles };
}

type SearchTranslate = (key: string, params?: Record<string, string>) => string;

export function localizeSearchLocationLabel(match: KnowledgeSearchItem, translate: SearchTranslate): string {
  const resolved = matchLocatorFor(match);
  if (resolved.kind === "node") return translate("spaces.search.find.defaultContentLabel");
  if (resolved.kind === "image-description")
    return translate("spaces.processing.matchBadge.imageDescription");
  if (resolved.kind === "video-cover") return translate("spaces.processing.matchBadge.videoCover");
  if (resolved.kind === "media-time-range") {
    return translate("spaces.processing.matchBadge.mediaTimeRange", {
      start: formatDurationMs(resolved.startMs),
      end: formatDurationMs(resolved.endMs),
    });
  }
  const raw = knowledgeLocationLabel(match.locator);
  if (raw === "Space content") return translate("spaces.search.find.defaultContentLabel");
  if (raw === "Note") return translate("spaces.search.categories.notes");
  return raw;
}
