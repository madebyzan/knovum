import { describe, expect, it } from "vitest";

import type { GroundedCitation } from "../../knowledge/schema/grounded-citation";
import {
  deleteMarkdownBranch,
  insertMarkdownChildBranch,
  insertMarkdownSiblingBranch,
  moveMarkdownBranch,
  renameMarkdownBranch,
} from "../markdown-tree-mutations";
import {
  markdownTreeToProjectionItem,
  parseMarkdownToTree,
  serializeMarkdownTree,
} from "../markdown-tree-parser";

const SAMPLE_MARKDOWN = [
  "Intro preamble paragraph.",
  "",
  "# Thesis",
  "",
  "Grounded claim supported by source [1].",
  "",
  "## Evidence A",
  "",
  "Detailed observation with stale citation [2].",
  "",
  "```markdown",
  "# Not a heading inside fenced code",
  "```",
  "",
  "## Uncited Section",
  "",
  "This section contains long prose without any citations attached yet.",
  "",
  "# Conclusion",
  "",
  "Wrap up.",
].join("\n");

const SAMPLE_CITATIONS: GroundedCitation[] = [
  {
    state: "current",
    index: 1,
    nodeId: "src-1",
    chunkId: "chunk-1",
    nodeTitle: "Paper A",
    sourceRevision: "rev-1",
    locator: { sourceRevision: "rev-1", location: { kind: "pdf", page: 2 } },
    quote: "Quote A",
  },
  {
    state: "detached",
    index: 2,
    nodeTitle: "Paper B",
    sourceRevision: "rev-0",
    locator: { sourceRevision: "rev-0", location: { kind: "pdf", page: 5 } },
    quote: "Quote B",
  },
];

describe("markdown-tree-codec", () => {
  it("parses H1-H6 hierarchy, ignores fenced code headings, and computes citation health", () => {
    const doc = parseMarkdownToTree("Research Note", SAMPLE_MARKDOWN, SAMPLE_CITATIONS);
    expect(doc.preamble).toBe("Intro preamble paragraph.");
    expect(doc.branches).toHaveLength(2);
    expect(doc.branches[0]!.title).toBe("Thesis");
    expect(doc.branches[0]!.citationIndices).toEqual([1]);
    expect(doc.branches[0]!.staleCitationCount).toBe(0);
    expect(doc.branches[0]!.children).toHaveLength(2);
    expect(doc.branches[0]!.children[0]!.title).toBe("Evidence A");
    expect(doc.branches[0]!.children[0]!.staleCitationCount).toBe(1);
    expect(doc.branches[0]!.children[1]!.hasUncitedProse).toBe(true);

    const projection = markdownTreeToProjectionItem(doc, {
      citations: (count) => `${count} cit`,
      stale: (count) => `${count} stale`,
      uncited: "Uncited",
    });
    expect(projection.children[0]!.children[0]!.badges).toEqual([
      { label: "1 cit", tone: "warning" },
      { label: "1 stale", tone: "danger" },
    ]);
    expect(projection.children[0]!.children[1]!.badges).toEqual([{ label: "Uncited", tone: "warning" }]);
  });

  it("reorders branches and auto-adjusts heading levels cleanly", () => {
    const doc = parseMarkdownToTree("Note", "# First\n\n## Child\n\n# Second");
    const childId = doc.branches[0]!.children[0]!.id;
    const secondId = doc.branches[1]!.id;
    const moved = moveMarkdownBranch(doc, childId, secondId, "inside");
    expect(moved.branches[0]!.children).toHaveLength(0);
    expect(moved.branches[1]!.children).toHaveLength(1);
    expect(moved.branches[1]!.children[0]!.level).toBe(2);

    const serialized = serializeMarkdownTree(moved);
    expect(serialized).toContain("# Second\n\n## Child");
  });

  it("supports child insertion, sibling insertion, rename, and deletion", () => {
    const doc = parseMarkdownToTree("Note", "# Alpha");
    const alphaId = doc.branches[0]!.id;
    const withChild = insertMarkdownChildBranch(doc, alphaId, "Alpha Child");
    const withSibling = insertMarkdownSiblingBranch(withChild.doc, alphaId, "Beta");
    const renamed = renameMarkdownBranch(withSibling.doc, withChild.branchId, "Renamed Child");
    expect(serializeMarkdownTree(renamed)).toBe("# Alpha\n\n## Renamed Child\n\n# Beta");

    const deleted = deleteMarkdownBranch(renamed, withSibling.branchId);
    expect(deleted.branches).toHaveLength(1);
  });
});
