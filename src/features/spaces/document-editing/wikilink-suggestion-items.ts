import { search } from "fast-fuzzy";

import { isSpaceSemanticNode } from "../model/knowledge/semantic-node";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceNodeKind } from "../model/nodes/node-payload";

const MAX_EMPTY_CANDIDATES = 12;
const MAX_SEARCH_CANDIDATES = 8;

interface WikiLinkSuggestionNodeItem {
  readonly kind: "node";
  readonly id: string;
  readonly nodeId: string;
  readonly title: string;
  readonly nodeKind: SpaceNodeKind;
}

interface WikiLinkSuggestionCreateItem {
  readonly kind: "create";
  readonly id: string;
  readonly targetTitle: string;
  readonly alias: string | null;
}

export type WikiLinkSuggestionItem = WikiLinkSuggestionNodeItem | WikiLinkSuggestionCreateItem;

export function parseWikiLinkSuggestionQuery(rawQuery: string): {
  targetTitle: string;
  alias: string | null;
} {
  const pipeIndex = rawQuery.indexOf("|");
  if (pipeIndex < 0) return { targetTitle: rawQuery.trim(), alias: null };
  const targetTitle = rawQuery.slice(0, pipeIndex).trim();
  const alias = rawQuery.slice(pipeIndex + 1).trim();
  return { targetTitle, alias: alias.length > 0 ? alias : null };
}

function collectCandidates(
  nodes: readonly SpaceCanvasNode[],
  excludeNodeId?: string,
): WikiLinkSuggestionNodeItem[] {
  const result: WikiLinkSuggestionNodeItem[] = [];
  for (const node of nodes) {
    if (node.id === excludeNodeId || !isSpaceSemanticNode(node)) continue;
    const title = node.data.title.trim();
    if (!title) continue;
    result.push({
      kind: "node",
      id: `node:${node.id}`,
      nodeId: node.id,
      title,
      nodeKind: node.data.kind,
    });
  }
  return result;
}

function rankMatches(candidates: readonly WikiLinkSuggestionNodeItem[], query: string) {
  const lower = query.toLowerCase();
  const fuzzy = search(query, [...candidates], {
    keySelector: (candidate) => candidate.title,
    threshold: 0.45,
  });
  return fuzzy
    .toSorted((a, b) => {
      const aLower = a.title.toLowerCase();
      const bLower = b.title.toLowerCase();
      const aScore = aLower === lower ? 2 : aLower.startsWith(lower) ? 1 : 0;
      const bScore = bLower === lower ? 2 : bLower.startsWith(lower) ? 1 : 0;
      return bScore - aScore;
    })
    .slice(0, MAX_SEARCH_CANDIDATES);
}

export function buildWikiLinkSuggestionItems(
  nodes: readonly SpaceCanvasNode[],
  rawQuery: string,
  excludeNodeId?: string,
): readonly WikiLinkSuggestionItem[] {
  const { targetTitle, alias } = parseWikiLinkSuggestionQuery(rawQuery);
  const candidates = collectCandidates(nodes, excludeNodeId);
  if (!targetTitle) return candidates.slice(0, MAX_EMPTY_CANDIDATES);

  const matched = rankMatches(candidates, targetTitle);
  const lower = targetTitle.toLowerCase();
  if (matched.some((item) => item.title.toLowerCase() === lower)) return matched;

  return [...matched, { kind: "create", id: `create:${targetTitle}`, targetTitle, alias }];
}
