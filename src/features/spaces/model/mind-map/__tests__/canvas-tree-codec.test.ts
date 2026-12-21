import { describe, expect, it } from "vitest";

import { SYSTEM_OBJECT_TYPE_IDS } from "../../knowledge/object-types";
import type { SpaceCanvasNode } from "../../nodes/canvas-node";
import type { SpaceRelation } from "../../relations/relation";
import { computeIncrementalBranchPosition, resolveSemanticBranchDefault } from "../canvas-semantic-branching";
import { canvasSubtreeToMarkdown, extractCanvasSubtree } from "../canvas-tree-codec";

function makeNode(id: string, data: SpaceCanvasNode["data"], x = 0, y = 0): SpaceCanvasNode {
  return { id, type: data.kind, data, initialPosition: { x, y } } as SpaceCanvasNode;
}

function makeRelation(
  id: string,
  sourceId: string,
  targetId: string,
  kind: SpaceRelation["kind"],
): SpaceRelation {
  return {
    id,
    spaceId: "space-1",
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

describe("canvas tree codec & semantic branching", () => {
  it("extracts a cycle-safe subtree and weaves it into Markdown with wikilink evidence", () => {
    const question = makeNode("q-1", {
      kind: "object",
      title: "Should we run ASR locally?",
      objectTypeId: SYSTEM_OBJECT_TYPE_IDS.question,
      status: "open",
      properties: { summary: "Evaluate latency and privacy" },
    });
    const claim = makeNode("c-1", {
      kind: "object",
      title: "Local Whisper stays under 600ms",
      objectTypeId: SYSTEM_OBJECT_TYPE_IDS.claim,
      status: "draft",
      properties: { summary: "Apple Silicon Metal acceleration" },
    });
    const evidence = makeNode("e-1", {
      kind: "object",
      title: "M3 Pro benchmark log",
      objectTypeId: SYSTEM_OBJECT_TYPE_IDS.evidence,
      status: "accepted",
      properties: { summary: "Median 420ms across 50 clips" },
    });

    const relations = [
      makeRelation("r-1", "q-1", "c-1", "answers"),
      makeRelation("r-2", "c-1", "e-1", "supports"),
      makeRelation("r-cycle", "e-1", "q-1", "related"),
    ];

    const subtree = extractCanvasSubtree("q-1", [question, claim, evidence], relations);
    expect(subtree?.children).toHaveLength(1);
    expect(subtree?.children[0]?.children).toHaveLength(1);

    const woven = canvasSubtreeToMarkdown(subtree!);
    expect(woven.title).toBe("Should we run ASR locally?");
    expect(woven.markdown).toContain("# Should we run ASR locally?");
    expect(woven.markdown).toContain("## Local Whisper stays under 600ms (answers)");
    expect(woven.markdown).toContain("- [supports] [[M3 Pro benchmark log]]");
  });

  it("derives semantic defaults and avoids existing node collisions when branching", () => {
    const question = makeNode(
      "q-1",
      {
        kind: "object",
        title: "Open question",
        objectTypeId: SYSTEM_OBJECT_TYPE_IDS.question,
        status: "open",
        properties: {},
      },
      100,
      200,
    );
    const plan = resolveSemanticBranchDefault(question, { defaultTitle: "New branch" });
    expect(plan.relationKind).toBe("answers");
    expect(plan.payload.kind).toBe("object");

    const blocker = makeNode("b-1", { kind: "markdown", title: "Occupant", text: "" }, 440, 200);
    const nextPos = computeIncrementalBranchPosition(question, "child", [question, blocker]);
    expect(nextPos.x).toBe(440);
    expect(nextPos.y).toBeGreaterThan(200);
  });
});
