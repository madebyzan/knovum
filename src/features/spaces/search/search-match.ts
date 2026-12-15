import type { KnowledgeSearchMatch } from "../model/knowledge/schema/search-match";

export type SearchScope = "space" | "global";

type SearchMatchOrigin = "lexical" | "hybrid" | "semantic";

export interface StructureSearchMatch {
  kind: "structure";
  structureNodeId: string;
  nodeKind: "group" | "section";
  title: string;
  spaceId?: string | undefined;
  spaceTitle?: string | undefined;
}

export type KnowledgeSearchItem = KnowledgeSearchMatch & {
  kind: "content";
  matchOrigin: SearchMatchOrigin;
};

export type UnifiedSearchMatch = StructureSearchMatch | KnowledgeSearchItem;

export type GlobalKnowledgeSearchMatch = KnowledgeSearchMatch & {
  kind: "content";
  spaceId: string;
  spaceTitle: string;
};

export interface GlobalStructureSearchMatch {
  kind: "structure";
  structureNodeId: string;
  nodeKind: "group" | "section";
  title: string;
  spaceId: string;
  spaceTitle: string;
}

export function searchMatchKey(match: UnifiedSearchMatch): string {
  const scopePrefix = match.spaceId ? `${match.spaceId}:` : "";
  return match.kind === "structure"
    ? `${scopePrefix}structure:${match.structureNodeId}`
    : `${scopePrefix}content:${match.chunkId}`;
}

export function knowledgeChunkKey(match: Pick<KnowledgeSearchMatch, "chunkId" | "spaceId">): string {
  return match.spaceId ? `${match.spaceId}:${match.chunkId}` : match.chunkId;
}
