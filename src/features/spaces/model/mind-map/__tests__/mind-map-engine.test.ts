import { describe, expect, it } from "vitest";

import {
  deleteMindMapBranch,
  insertMindMapChildBranch,
  insertMindMapSiblingBranch,
  moveMindMapBranch,
  renameMindMapBranch,
} from "../markdown-mind-map-mutations";
import {
  collectOverviewCollapsedIds,
  parseMarkdownToMindMap,
  serializeMarkdownMindMap,
} from "../markdown-mind-map-parser";
import { MIND_MAP_ROOT_ID } from "../mind-map-document";
import { resolveMindMapArrowNeighbor } from "../mind-map-geometry";
import { computeMindMapLayout } from "../mind-map-layout";
import { serializeMindMapToSvg } from "../mind-map-svg-export";

const SAMPLE_DOC = [
  "Executive intro paragraph.",
  "",
  "## Architecture",
  "",
  "Core design choices [1].",
  "",
  "### Storage",
  "",
  "SQLite append-only migrations [2].",
  "",
  "## Performance",
  "",
  "Virtualization keeps large lists fast.",
].join("\n");

describe("mind-map engine", () => {
  it("parses headings, citations, excerpts, and serializes losslessly", () => {
    const parsed = parseMarkdownToMindMap("System Design", SAMPLE_DOC, [
      { index: 1, nodeId: "src-1", spaceId: "s", state: "current" } as never,
      { index: 2, nodeId: "src-2", spaceId: "s", state: "stale" } as never,
    ]);
    expect(parsed.branches).toHaveLength(2);
    expect(parsed.branches[0]?.citationIndices).toEqual([1]);
    expect(parsed.branches[0]?.children[0]?.staleCitationCount).toBe(1);
    expect(parsed.branches[1]?.hasUncitedProse).toBe(true);
    expect(parsed.branches[0]?.bodyExcerpt).toContain("Core design choices");
    expect(serializeMarkdownMindMap(parsed)).toBe(SAMPLE_DOC);
  });

  it("applies branch insert, rename, drag-relevel, and delete mutations cleanly", () => {
    const parsed = parseMarkdownToMindMap("System Design", SAMPLE_DOC);
    const added = insertMindMapChildBranch(parsed, parsed.branches[1]!.id, "Benchmarks");
    const sibling = insertMindMapSiblingBranch(added.doc, added.branchId, "Profiling");
    const renamed = renameMindMapBranch(sibling.doc, sibling.branchId, "CPU Profiling");
    const moved = moveMindMapBranch(
      renamed,
      parsed.branches[0]!.children[0]!.id,
      parsed.branches[1]!.id,
      "inside",
    );
    const serialized = serializeMarkdownMindMap(moved);
    expect(serialized).toContain("### Benchmarks");
    expect(serialized).toContain("### CPU Profiling");
    expect(serialized).toContain("### Storage");

    const deleted = deleteMindMapBranch(moved, sibling.branchId);
    expect(serializeMarkdownMindMap(deleted)).not.toContain("CPU Profiling");
  });

  it("balances primary branches in mind-map mode and supports directional keyboard navigation", () => {
    const parsed = parseMarkdownToMindMap("System Design", SAMPLE_DOC);
    const balanced = computeMindMapLayout(parsed, { mode: "mind-map" });
    const rightPrimary = balanced.nodes.find((node) => node.depth === 1 && node.side === "right");
    const leftPrimary = balanced.nodes.find((node) => node.depth === 1 && node.side === "left");
    expect(rightPrimary).toBeDefined();
    expect(leftPrimary).toBeDefined();
    expect(resolveMindMapArrowNeighbor(balanced.nodes, MIND_MAP_ROOT_ID, "ArrowRight")).toBe(
      rightPrimary?.id,
    );
    expect(resolveMindMapArrowNeighbor(balanced.nodes, MIND_MAP_ROOT_ID, "ArrowLeft")).toBe(leftPrimary?.id);
    expect(resolveMindMapArrowNeighbor(balanced.nodes, rightPrimary!.id, "ArrowLeft")).toBe(MIND_MAP_ROOT_ID);

    const svg = serializeMindMapToSvg(balanced);
    expect(svg).toContain("<svg");
    expect(svg).toContain("System Design");
  });

  it("auto-collapses depth >= 2 branches on large documents for progressive disclosure", () => {
    const headings = Array.from(
      { length: 7 },
      (_, index) => `## Section ${index + 1}\n### Sub ${index + 1}\n#### Leaf ${index + 1}`,
    ).join("\n");
    const doc = parseMarkdownToMindMap("Large Report", headings);
    const collapsed = collectOverviewCollapsedIds(doc);
    expect(collapsed.size).toBe(7);
  });
});
