import { describe, expect, it } from "vitest";

import { SYSTEM_OBJECT_TYPE_IDS } from "../../knowledge/object-types";
import type { SpaceCanvasNode } from "../../nodes/canvas-node";
import type { SpaceRelation } from "../../relations/relation";
import { computeIncrementalBranchPosition, resolveSemanticBranchDefault } from "../canvas-semantic-branching";
import {
  canvasSubtreeToMarkdown,
  extractCanvasSubtree,
  markdownTreeToCanvasPlan,
  summarizeCanvasSubtree,
} from "../canvas-tree-codec";
import { parseMarkdownToTree } from "../markdown-tree-parser";

function makeNode(id: string, data: SpaceCanvasNode["data"], x = 0, y = 0): SpaceCanvasNode {
  return { id, type: data.kind, data, initialPosition: { x, y } } as SpaceCanvasNode;
}

function makeRelation(input: {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly kind: SpaceRelation["kind"];
  readonly status?: SpaceRelation["status"];
}): SpaceRelation {
  return {
    id: input.id,
    spaceId: "space-1",
    sourceId: input.sourceId,
    targetId: input.targetId,
    kind: input.kind,
    origin: "asserted",
    rationale: "",
    status: input.status ?? "active",
    actorKind: "human",
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("canvas-tree-codec", () => {
  it("extracts cycle-safe subtrees, summarizes evidence/contested counts, and weaves Markdown", () => {
    const question = makeNode("q1", {
      kind: "object",
      title: "Does local indexing scale?",
      objectTypeId: SYSTEM_OBJECT_TYPE_IDS.question,
      status: "open",
      properties: { question: "Can we handle 10k chunks locally?" },
    });
    const claim = makeNode("c1", {
      kind: "object",
      title: "Hybrid BM25+Vector stays under 50ms",
      objectTypeId: SYSTEM_OBJECT_TYPE_IDS.claim,
      status: "draft",
      properties: { statement: "Benchmarks confirm sub-50ms P95." },
    });
    const evidence = makeNode("e1", {
      kind: "object",
      title: "Benchmark Log",
      objectTypeId: SYSTEM_OBJECT_TYPE_IDS.evidence,
      status: "contested",
      properties: { observation: "P95 measured at 38ms." },
    });
    const relations = [
      makeRelation({ id: "r1", sourceId: "q1", targetId: "c1", kind: "answers" }),
      makeRelation({ id: "r2", sourceId: "c1", targetId: "e1", kind: "supports" }),
      makeRelation({ id: "r3", sourceId: "e1", targetId: "q1", kind: "related" }), // cycle back to root
    ];

    const subtree = extractCanvasSubtree("q1", [question, claim, evidence], relations)!;
    const stats = summarizeCanvasSubtree(subtree);
    expect(stats).toEqual({ descendantCount: 2, evidenceCount: 1, contestedCount: 1 });

    const { title, markdown } = canvasSubtreeToMarkdown(subtree);
    expect(title).toBe("Does local indexing scale?");
    expect(markdown).toContain("# Does local indexing scale?");
    expect(markdown).toContain("## Hybrid BM25+Vector stays under 50ms (answers)");
    expect(markdown).toContain("- [supports] [[Benchmark Log]] — P95 measured at 38ms.");
  });

  it("explodes a Markdown tree into a non-overlapping canvas plan", () => {
    const doc = parseMarkdownToTree("Architecture", "# Layer 1\n\n## Detail A\n\n## Detail B\n\n# Layer 2");
    const plan = markdownTreeToCanvasPlan(doc, { x: 100, y: 200 });
    expect(plan).toHaveLength(5);
    expect(plan[0]!.payload.title).toBe("Architecture");
    expect(plan[1]!.position.x).toBeGreaterThan(plan[0]!.position.x);
    expect(plan[2]!.position.x).toBeGreaterThan(plan[1]!.position.x);
    expect(plan[2]!.position.y).not.toBe(plan[3]!.position.y);
  });

  it("resolves semantic branching defaults and collision-free incremental positions", () => {
    const question = makeNode("q1", {
      kind: "object",
      title: "Why?",
      objectTypeId: SYSTEM_OBJECT_TYPE_IDS.question,
      status: "open",
      properties: {},
    });
    const childPlan = resolveSemanticBranchDefault(question, { defaultTitle: "New branch" });
    expect(childPlan.relationKind).toBe("answers");
    expect(childPlan.payload).toMatchObject({
      kind: "object",
      objectTypeId: SYSTEM_OBJECT_TYPE_IDS.claim,
    });

    const occupied = makeNode("n2", { kind: "markdown", title: "Existing", text: "" }, 340, 0);
    const pos = computeIncrementalBranchPosition(question, "child", [question, occupied]);
    expect(pos).toEqual({ x: 340, y: 180 });
  });
});
