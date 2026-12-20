import { describe, expect, it } from "vitest";

import { buildUniqueWikiLinkTitleIndex } from "../../model/knowledge/wikilink-target";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { buildWikiLinkSuggestionItems, parseWikiLinkSuggestionQuery } from "../wikilink-suggestion-options";

function markdownNode(id: string, title: string): SpaceCanvasNode {
  return {
    id,
    position: { x: 0, y: 0 },
    dimensions: { width: 240, height: 160 },
    data: {
      kind: "markdown",
      title,
      text: "",
      summary: "",
      tags: [],
      properties: {},
      createdAt: 0,
      updatedAt: 0,
      knowledgeRevision: "rev-1",
    },
  } as unknown as SpaceCanvasNode;
}

function portalNode(id: string, title: string): SpaceCanvasNode {
  return {
    id,
    position: { x: 0, y: 0 },
    dimensions: { width: 120, height: 120 },
    data: { kind: "portal", title, targetSpaceId: "sp-2", createdAt: 0, updatedAt: 0 },
  } as unknown as SpaceCanvasNode;
}

describe("WikiLink suggestion query & ranking", () => {
  it("parses target title and optional alias from suggestion query", () => {
    expect(parseWikiLinkSuggestionQuery("Architecture")).toEqual({
      targetTitle: "Architecture",
      alias: null,
    });
    expect(parseWikiLinkSuggestionQuery("Architecture | System Overview ")).toEqual({
      targetTitle: "Architecture",
      alias: "System Overview",
    });
    expect(parseWikiLinkSuggestionQuery("Architecture|   ")).toEqual({
      targetTitle: "Architecture",
      alias: null,
    });
  });

  it("filters semantic nodes, excludes current node, and offers create + unresolved when no exact match", () => {
    const nodes = [
      markdownNode("self", "Current Note"),
      markdownNode("n1", "Architecture Notes"),
      markdownNode("n2", "Roadmap 2026"),
      portalNode("p1", "Architecture Portal"),
    ];

    const emptyQuery = buildWikiLinkSuggestionItems(nodes, "", "self");
    expect(emptyQuery.map((item) => item.id)).toEqual(["node:n1", "node:n2"]);

    const partial = buildWikiLinkSuggestionItems(nodes, "Arch|Arch doc", "self");
    expect(partial.map((item) => item.kind)).toEqual(["node", "create"]);
    expect(partial[1]).toMatchObject({ kind: "create", targetTitle: "Arch", alias: "Arch doc" });

    const exact = buildWikiLinkSuggestionItems(nodes, "architecture notes", "self");
    expect(exact).toHaveLength(1);
    expect(exact[0]).toMatchObject({ kind: "node", nodeId: "n1" });
  });

  it("resolves unique case-insensitive titles and rejects ambiguous duplicate titles", () => {
    const unique = buildUniqueWikiLinkTitleIndex([
      markdownNode("n1", "Architecture"),
      markdownNode("n2", "Roadmap"),
    ]);
    expect(unique.get("architecture")?.id).toBe("n1");

    const duplicate = buildUniqueWikiLinkTitleIndex([
      markdownNode("n1", "Architecture"),
      markdownNode("n2", "architecture"),
    ]);
    expect(duplicate.get("architecture")).toBeUndefined();
  });
});
