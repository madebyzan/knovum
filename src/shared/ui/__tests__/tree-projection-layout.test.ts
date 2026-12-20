import { describe, expect, it } from "vitest";

import type { TreeProjectionItem } from "../tree-projection-geometry";
import { computeBidirectionalTreeLayout, computeTreeProjectionLayout } from "../tree-projection-layout";

const SAMPLE_TREE: TreeProjectionItem = {
  id: "root",
  title: "Root",
  children: [
    {
      id: "a",
      title: "Branch A",
      edgeLabel: "supports",
      edgeTone: "success",
      children: [
        { id: "a1", title: "Leaf A1", children: [] },
        { id: "a2", title: "Leaf A2", children: [] },
      ],
    },
    {
      id: "b",
      title: "Branch B",
      edgeLabel: "contradicts",
      edgeTone: "danger",
      children: [],
    },
  ],
};

describe("tree-projection-layout", () => {
  it("computes deterministic non-overlapping horizontal coordinates and Bezier edges", () => {
    const geometry = computeTreeProjectionLayout(SAMPLE_TREE);
    expect(geometry.nodes).toHaveLength(5);
    expect(geometry.edges).toHaveLength(4);
    const root = geometry.nodes.find((node) => node.id === "root")!;
    const branchA = geometry.nodes.find((node) => node.id === "a")!;
    const leafA1 = geometry.nodes.find((node) => node.id === "a1")!;
    expect(branchA.xPx).toBeGreaterThan(root.xPx);
    expect(leafA1.xPx).toBeGreaterThan(branchA.xPx);
    expect(geometry.edges.every((edge) => edge.path.startsWith("M ") && edge.path.includes(" C "))).toBe(
      true,
    );
  });

  it("hides descendants of collapsed branches and records hidden counts", () => {
    const geometry = computeTreeProjectionLayout(SAMPLE_TREE, {
      collapsedIds: new Set(["a"]),
    });
    expect(geometry.nodes.map((node) => node.id)).toEqual(["root", "a", "b"]);
    const branchA = geometry.nodes.find((node) => node.id === "a")!;
    expect(branchA.collapsed).toBe(true);
    expect(branchA.hiddenDescendantCount).toBe(2);
  });

  it("places upstream branches to the left and downstream branches to the right in bidirectional mode", () => {
    const geometry = computeBidirectionalTreeLayout(
      { id: "focus", title: "Focus" },
      [{ id: "up", title: "Upstream Evidence", edgeLabel: "supports", edgeTone: "success", children: [] }],
      [{ id: "down", title: "Downstream Decision", edgeLabel: "depends-on", children: [] }],
    );
    const focus = geometry.nodes.find((node) => node.id === "focus")!;
    const up = geometry.nodes.find((node) => node.id === "up")!;
    const down = geometry.nodes.find((node) => node.id === "down")!;
    expect(up.side).toBe("left");
    expect(down.side).toBe("right");
    expect(up.xPx).toBeLessThan(focus.xPx);
    expect(down.xPx).toBeGreaterThan(focus.xPx);
  });
});
