import { describe, expect, it } from "vitest";

import type { WikiLinkBacklink } from "../../../../../shared/contracts/generated/spaces/WikiLinkBacklink";
import type { SpaceCanvasNode } from "../../nodes/canvas-node";
import type { SpaceRelation } from "../../relations/relation";
import {
  buildBidirectionalLineageProjection,
  buildLocalWikilinkRadialProjection,
  extractOutgoingWikiLinkTargets,
} from "../lineage-projection";

function noteNode(id: string, title: string): SpaceCanvasNode {
  return {
    id,
    type: "markdown",
    data: { kind: "markdown", title, text: "" },
    initialPosition: { x: 0, y: 0 },
  };
}

function relation(
  id: string,
  sourceId: string,
  targetId: string,
  kind: SpaceRelation["kind"],
): SpaceRelation {
  return {
    id,
    spaceId: "s1",
    sourceId,
    targetId,
    kind,
    origin: "asserted",
    rationale: "",
    status: "active",
    actorKind: "human",
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("lineage-projection", () => {
  it("projects upstream dependencies left and downstream derivations right", () => {
    const nodes = [noteNode("src", "Source PDF"), noteNode("mid", "Synthesis"), noteNode("dec", "Decision")];
    const relations = [
      relation("r1", "src", "mid", "supports"),
      relation("r2", "mid", "dec", "derives-from"),
    ];
    const lineage = buildBidirectionalLineageProjection("mid", nodes, relations, {
      contestedBadge: "Contested",
    })!;
    expect(lineage.center.id).toBe("mid");
    expect(lineage.leftBranches.map((item) => item.id)).toEqual(["src"]);
    expect(lineage.rightBranches.map((item) => item.id)).toEqual(["dec"]);
  });

  it("extracts outgoing wikilinks and builds a local radial neighborhood", () => {
    expect(extractOutgoingWikiLinkTargets("See [[Alpha|a]] and [[Beta#sec]] and [[Alpha]].")).toEqual([
      "Alpha",
      "Beta",
    ]);

    const focus = noteNode("n1", "Current Note");
    const alpha = noteNode("n2", "Alpha");
    const backlink: WikiLinkBacklink = {
      sourceNodeId: "n3",
      sourceTitle: "Incoming Note",
      sourceKind: "markdown",
      alias: null,
      occurrenceIndex: 0,
      contextSnippet: "Refers to [[Current Note]]",
    };

    const radial = buildLocalWikilinkRadialProjection({
      focusNode: focus,
      markdown: "Links to [[Alpha]] and [[Missing Note]].",
      nodes: [focus, alpha],
      backlinks: [backlink],
      unresolvedBacklinks: [],
      relations: [],
      labels: {
        backlinkEdge: "backlink",
        outgoingLinkEdge: "link",
        unresolvedBadge: "Uncreated",
        contestedBadge: "Contested",
      },
    });
    expect(radial.leftBranches.map((item) => item.id)).toEqual(["n3"]);
    expect(radial.rightBranches.map((item) => item.title)).toEqual(["Alpha", "Missing Note"]);
    expect(radial.rightBranches[1]!.badges).toEqual([{ label: "Uncreated", tone: "warning" }]);
  });
});
