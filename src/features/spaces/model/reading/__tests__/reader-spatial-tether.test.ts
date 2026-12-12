import { describe, expect, it } from "vitest";

import type { SpaceCanvasNode } from "../../nodes/canvas-node";
import type { SpaceRelation } from "../../relations/relation";
import {
  computeSpatialTetherGeometry,
  estimateReadingMinutes,
  projectNodeLineage,
} from "../reader-spatial-tether";

function stubMarkdownNode(id: string, title = id): SpaceCanvasNode {
  return {
    id,
    type: "markdown",
    initialPosition: { x: 0, y: 0 },
    data: {
      kind: "markdown",
      title,
      text: "",
      tags: [],
    },
  };
}

function stubRelation(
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
    origin: "explicit",
    rationale: "",
    status: "active",
    actorKind: "user",
    createdAt: 0,
    updatedAt: 0,
  };
}

describe("reader spatial tether domain", () => {
  it("projects upstream sources, downstream derived nodes, and symmetric related counts without duplicates", () => {
    const nodes = [
      stubMarkdownNode("doc"),
      stubMarkdownNode("src-1"),
      stubMarkdownNode("der-1"),
      stubMarkdownNode("rel-1"),
    ];
    const relations = [
      stubRelation("r1", "doc", "src-1", "derives_from"),
      stubRelation("r2", "doc", "src-1", "cites"),
      stubRelation("r3", "der-1", "doc", "derives_from"),
      stubRelation("r4", "doc", "rel-1", "related"),
    ];

    const lineage = projectNodeLineage("doc", nodes, relations);
    expect(lineage.sources.map((entry) => entry.node.id)).toEqual(["src-1"]);
    expect(lineage.derived.map((entry) => entry.node.id)).toEqual(["der-1"]);
    expect(lineage.relatedCount).toBe(1);
  });

  it("estimates reading minutes for both English and CJK prose", () => {
    expect(estimateReadingMinutes("   ")).toBeUndefined();
    expect(estimateReadingMinutes("Short note")).toBe(1);
    expect(estimateReadingMinutes("word ".repeat(660))).toBe(3);
    expect(estimateReadingMinutes("字".repeat(1260))).toBe(3);
  });

  it("computes an in-viewport cubic Bezier path and clamps off-viewport targets cleanly", () => {
    const inside = computeSpatialTetherGeometry({
      origin: { x: 420, y: 210 },
      target: { x: 680, y: 260 },
      canvasBounds: { x: 480, y: 0, width: 720, height: 800 },
    });
    expect(inside.targetWithinViewport).toBe(true);
    expect(inside.targetX).toBe(680);
    expect(inside.targetY).toBe(260);
    expect(inside.svgPath).toContain("M 420 210 C ");

    const outside = computeSpatialTetherGeometry({
      origin: { x: 420, y: 210 },
      target: { x: 1600, y: -120 },
      canvasBounds: { x: 480, y: 0, width: 720, height: 800 },
    });
    expect(outside.targetWithinViewport).toBe(false);
    expect(outside.targetX).toBe(1190);
    expect(outside.targetY).toBe(10);
  });
});
