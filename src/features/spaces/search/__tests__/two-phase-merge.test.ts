import { describe, expect, it } from "vitest";

import type { KnowledgeSearchMatch } from "../../model/knowledge/schema/search-match";
import { mergeTwoPhaseMatches } from "../two-phase-merge";

function makeMatch(overrides: Partial<KnowledgeSearchMatch> & { chunkId: string }): KnowledgeSearchMatch {
  return {
    nodeId: "node-1",
    nodeKind: "note",
    nodeTitle: "Architecture Notes",
    chunkKind: "text",
    sourceRevision: "rev-1",
    locator: { sourceRevision: "rev-1", location: { kind: "note" } },
    snippet: "matched ‹snippet›",
    text: "matched snippet",
    score: 1,
    ...overrides,
  };
}

describe("mergeTwoPhaseMatches", () => {
  it("returns lexical hits directly when Phase 2 hybrid hits have not arrived", () => {
    const lexical = [
      makeMatch({ chunkId: "c1", lexicalScore: 10 }),
      makeMatch({ chunkId: "c2", lexicalScore: 8 }),
    ];
    const merged = mergeTwoPhaseMatches(lexical, undefined);

    expect(merged.directMatches.map((item) => item.chunkId)).toEqual(["c1", "c2"]);
    expect(merged.directMatches.every((item) => item.matchOrigin === "lexical")).toBe(true);
    expect(merged.semanticMatches).toEqual([]);
  });

  it("preserves Phase 1 lexical order, enriches overlapping hits, and isolates semantic-only recalls", () => {
    const lexical = [
      makeMatch({ chunkId: "c1", lexicalScore: 12 }),
      makeMatch({ chunkId: "c2", lexicalScore: 5 }),
    ];
    const hybrid = [
      makeMatch({ chunkId: "c2", score: 0.9, lexicalScore: 5, semanticScore: 0.88 }),
      makeMatch({ chunkId: "c3", score: 0.7, semanticScore: 0.81 }),
      makeMatch({ chunkId: "c1", score: 0.5, lexicalScore: 12 }),
    ];

    const merged = mergeTwoPhaseMatches(lexical, hybrid);

    expect(merged.directMatches.map((item) => item.chunkId)).toEqual(["c1", "c2"]);
    expect(merged.directMatches[0]?.matchOrigin).toBe("lexical");
    expect(merged.directMatches[1]?.matchOrigin).toBe("hybrid");
    expect(merged.directMatches[1]?.semanticScore).toBe(0.88);
    expect(merged.semanticMatches.map((item) => item.chunkId)).toEqual(["c3"]);
    expect(merged.semanticMatches[0]?.matchOrigin).toBe("semantic");
  });

  it("deduplicates global matches using spaceId + chunkId", () => {
    const lexical = [makeMatch({ chunkId: "c1", spaceId: "s1", spaceTitle: "Space A" })];
    const hybrid = [
      makeMatch({ chunkId: "c1", spaceId: "s1", spaceTitle: "Space A", semanticScore: 0.75 }),
      makeMatch({ chunkId: "c1", spaceId: "s2", spaceTitle: "Space B", semanticScore: 0.72 }),
    ];

    const merged = mergeTwoPhaseMatches(lexical, hybrid);

    expect(merged.directMatches).toHaveLength(1);
    expect(merged.directMatches[0]?.spaceId).toBe("s1");
    expect(merged.semanticMatches).toHaveLength(1);
    expect(merged.semanticMatches[0]?.spaceId).toBe("s2");
  });
});
