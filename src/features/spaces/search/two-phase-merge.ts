import type { KnowledgeSearchMatch } from "../model/knowledge/schema/search-match";
import { knowledgeChunkKey, type KnowledgeSearchItem } from "./search-match";

export interface TwoPhaseKnowledgeMatches {
  readonly directMatches: readonly KnowledgeSearchItem[];
  readonly semanticMatches: readonly KnowledgeSearchItem[];
}

/**
 * Merges instant Phase 1 lexical hits with Phase 2 hybrid/semantic hits without shifting existing
 * lexical rows or stealing active keyboard focus. Overlapping hits stay in place with enriched
 * semantic scores; semantic-only recalls appear in a dedicated trailing group.
 */
export function mergeTwoPhaseMatches(
  lexicalMatches: readonly KnowledgeSearchMatch[],
  hybridMatches: readonly KnowledgeSearchMatch[] | undefined,
): TwoPhaseKnowledgeMatches {
  if (!hybridMatches || hybridMatches.length === 0) {
    return {
      directMatches: lexicalMatches.map((match) => ({
        ...match,
        kind: "content" as const,
        matchOrigin: "lexical" as const,
      })),
      semanticMatches: [],
    };
  }

  const hybridByKey = new Map<string, KnowledgeSearchMatch>();
  for (const match of hybridMatches) {
    hybridByKey.set(knowledgeChunkKey(match), match);
  }

  const seenDirectKeys = new Set<string>();
  const directMatches: KnowledgeSearchItem[] = lexicalMatches.map((match) => {
    const key = knowledgeChunkKey(match);
    seenDirectKeys.add(key);
    const hybrid = hybridByKey.get(key);
    if (hybrid?.semanticScore !== undefined) {
      return {
        ...match,
        semanticScore: hybrid.semanticScore,
        kind: "content" as const,
        matchOrigin: "hybrid" as const,
      };
    }
    return {
      ...match,
      kind: "content" as const,
      matchOrigin: "lexical" as const,
    };
  });

  const semanticMatches: KnowledgeSearchItem[] = [];
  for (const match of hybridMatches) {
    const key = knowledgeChunkKey(match);
    if (seenDirectKeys.has(key)) continue;
    semanticMatches.push({
      ...match,
      kind: "content" as const,
      matchOrigin: "semantic" as const,
    });
  }

  return { directMatches, semanticMatches };
}
