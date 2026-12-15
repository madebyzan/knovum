import { spaceCanvasOverviewSource } from "../assets/node-preview-source";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceNodePayload } from "../model/nodes/node-payload";
import type { SpaceRelation } from "../model/relations/relation";
import type { StructureNode } from "../model/structure/schema/structure";
import type { KnowledgeSearchItem, StructureSearchMatch, UnifiedSearchMatch } from "./search-match";

export interface NodeVisualContext {
  readonly thumbnailSrc: string;
  readonly subtitle: string | null;
  readonly relationCount: number;
  readonly objectTypeLabel: string | null;
}

export interface StructureSpatialContext {
  readonly memberCount: number;
  readonly sampleTitles: readonly string[];
}

export interface SearchPreviewTarget {
  readonly match: UnifiedSearchMatch;
  readonly siblingHits: readonly KnowledgeSearchItem[];
  readonly nodeContext: NodeVisualContext | null;
  readonly spatialContext: StructureSpatialContext | null;
}

export interface DefaultNodePreviewTarget {
  readonly node: SpaceCanvasNode;
  readonly nodeContext: NodeVisualContext;
}

export function buildNodeThumbnailMap(nodes: readonly SpaceCanvasNode[]): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const node of nodes) {
    const source = spaceCanvasOverviewSource(node.data);
    if (source) map.set(node.id, source);
  }
  return map;
}

function resolveNodeSubtitle(data: SpaceNodePayload): string | null {
  if ("fileName" in data && data.fileName) return data.fileName;
  if ("siteName" in data && data.siteName) return data.siteName;
  if ("url" in data && data.url) return data.url;
  return null;
}

function countNodeRelations(nodeId: string, relations: readonly SpaceRelation[]): number {
  let count = 0;
  for (const relation of relations) {
    if (relation.sourceId === nodeId || relation.targetId === nodeId) count += 1;
  }
  return count;
}

export function resolveNodeVisualContext(
  node: SpaceCanvasNode | undefined,
  relations: readonly SpaceRelation[],
): NodeVisualContext | null {
  if (!node) return null;
  return {
    thumbnailSrc: spaceCanvasOverviewSource(node.data),
    subtitle: resolveNodeSubtitle(node.data),
    relationCount: countNodeRelations(node.id, relations),
    objectTypeLabel: node.data.kind === "object" ? node.data.objectTypeId : null,
  };
}

export function resolveStructureSpatialContext(
  match: StructureSearchMatch,
  structure: readonly StructureNode[],
  nodeById: ReadonlyMap<string, SpaceCanvasNode>,
): StructureSpatialContext | null {
  const targetParentId = match.structureNodeId;
  const directChildren = structure.filter((item) => item.parentId === targetParentId);
  if (directChildren.length === 0) {
    return structure.some((item) => item.id === targetParentId) ? { memberCount: 0, sampleTitles: [] } : null;
  }
  const sampleTitles: string[] = [];
  for (const child of directChildren) {
    if (sampleTitles.length >= 4) break;
    const title = child.kind === "content" ? nodeById.get(child.nodeId)?.data.title : child.title;
    if (title) sampleTitles.push(title);
  }
  return { memberCount: directChildren.length, sampleTitles };
}

export function collectSiblingNodeHits(
  target: KnowledgeSearchItem,
  allMatches: readonly UnifiedSearchMatch[],
): readonly KnowledgeSearchItem[] {
  const hits: KnowledgeSearchItem[] = [];
  for (const item of allMatches) {
    if (item.kind === "content" && item.nodeId === target.nodeId && item.spaceId === target.spaceId) {
      hits.push(item);
    }
  }
  return hits.length > 0 ? hits : [target];
}
