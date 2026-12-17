import { z } from "zod";

import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import { knowledgeSearchMatchSchema } from "../model/knowledge/schema/search-match";
import type { KnowledgeSearchResponse } from "../model/knowledge/schema/search-response";
import { searchSpaceKnowledgeHybrid } from "../structure/indexing/hybrid-search";
import type { GlobalKnowledgeSearchMatch, GlobalStructureSearchMatch } from "./search-match";
import { markSpaceSubstring, searchTerms } from "./search-snippet";

const globalKnowledgeSearchMatchSchema = knowledgeSearchMatchSchema.extend({
  spaceId: z.string().min(1),
  spaceTitle: z.string(),
});

const globalStructureSearchMatchSchema = z
  .object({
    structureNodeId: z.string().min(1),
    nodeKind: z.enum(["group", "section"]),
    title: z.string(),
    spaceId: z.string().min(1),
    spaceTitle: z.string(),
  })
  .strict();

export interface GlobalSearchOptions {
  semantic?: boolean;
  signal?: AbortSignal;
}

export interface GlobalKnowledgeSearchOutcome {
  matches: GlobalKnowledgeSearchMatch[];
  semantic: KnowledgeSearchResponse["semantic"];
}

export async function searchGlobalKnowledge(
  value: string,
  { semantic = false, signal }: GlobalSearchOptions = {},
): Promise<GlobalKnowledgeSearchOutcome> {
  if (!value.trim()) return { matches: [], semantic: "empty" };
  const response = await searchSpaceKnowledgeHybrid(null, value, {
    semantic,
    ...(signal ? { signal } : {}),
  });
  const knowledge = z.array(globalKnowledgeSearchMatchSchema).parse(response.matches);
  const terms = searchTerms(value);
  return {
    matches: knowledge.map((row) =>
      Object.assign({}, row, {
        kind: "content" as const,
        snippet: row.snippet === row.text ? markSpaceSubstring(row.text, terms) : row.snippet,
      }),
    ),
    semantic: response.semantic,
  };
}

export async function searchGlobalStructure(value: string): Promise<GlobalStructureSearchMatch[]> {
  if (!value.trim()) return [];
  const structureSource = await invokeCommand<z.infer<typeof globalStructureSearchMatchSchema>[]>(
    "plugin:spaces|search_structure_global",
    {
      request: { query: value },
    },
  );
  const structure = z.array(globalStructureSearchMatchSchema).parse(structureSource);
  return structure.map((row) => Object.assign({}, row, { kind: "structure" as const }));
}
