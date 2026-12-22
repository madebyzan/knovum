import { describe, expect, it } from "vitest";

import { buildParsedMindMapDocument, extractMindMapBranchBodyMarkdown } from "../document";
import { navigateMindMapNode } from "../navigation";
import {
  DEFAULT_MIND_MAP_LAYOUT_ID,
  DEFAULT_MIND_MAP_THEME_ID,
  isMindMapLayoutId,
  isMindMapThemeId,
  MIND_MAP_LAYOUT_SPACING,
  MIND_MAP_THEME_IDS,
  resolveMindMapLayout,
  resolveMindMapTheme,
} from "../theme";

const REPORT_MARKDOWN = [
  "## Architecture",
  "",
  "Core layered boundaries [C1].",
  "",
  "- Pure L0 models [C2]",
  "  - Zero Vue imports",
  "- L3 presentation views",
  "",
  "## Performance",
  "",
  "### Virtualization",
  "",
  "Keeps 1,000+ rows smooth.",
].join("\n");

describe("mind-map document model", () => {
  it("roots title-less Markdown, strips canvas citations, tracks ancestor headings, and flags inspector content", () => {
    const parsed = buildParsedMindMapDocument("System Design", REPORT_MARKDOWN);
    expect(parsed.indexById.get(parsed.root.id)).toMatchObject({
      label: "System Design",
      isRoot: true,
      hasInspectorContent: false,
      breadcrumbs: [],
    });
    expect(parsed.root.children).toHaveLength(2);

    const archNode = parsed.root.children[0]!;
    expect(parsed.indexById.get(archNode.id)).toMatchObject({
      label: "Architecture",
      headingIndex: 0,
      nearestHeadingIndex: 0,
      notesCount: 1,
      childCount: 2,
      hasInspectorContent: true,
    });
    expect(parsed.indexById.get(archNode.children[0]!.id)).toMatchObject({
      label: "Pure L0 models",
      headingIndex: undefined,
      nearestHeadingIndex: 0,
      hasInspectorContent: true,
      breadcrumbs: ["Architecture"],
    });
    expect(parsed.indexById.get(archNode.children[1]!.id)).toMatchObject({
      label: "L3 presentation views",
      nearestHeadingIndex: 0,
      hasInspectorContent: false,
    });

    const perfNode = parsed.root.children[1]!;
    expect(parsed.indexById.get(perfNode.id)).toMatchObject({
      headingIndex: 1,
      hasInspectorContent: false,
    });
    expect(parsed.indexById.get(perfNode.children[0]!.id)).toMatchObject({
      headingIndex: 2,
      nearestHeadingIndex: 2,
      hasInspectorContent: true,
      breadcrumbs: ["Performance"],
    });
  });

  it("extracts clean branch body Markdown while preserving citations and paragraphs", () => {
    const parsed = buildParsedMindMapDocument("System Design", REPORT_MARKDOWN);
    const archNode = parsed.root.children[0]!;
    const headingBody = extractMindMapBranchBodyMarkdown(parsed, archNode.id);
    expect(headingBody).not.toContain("## Architecture");
    expect(headingBody).toContain("Core layered boundaries [C1].");
    expect(headingBody).toContain("- Pure L0 models [C2]");

    const leafBulletNode = archNode.children[1]!;
    expect(extractMindMapBranchBodyMarkdown(parsed, leafBulletNode.id)).toBe("L3 presentation views");

    const virtNode = parsed.root.children[1]!.children[0]!;
    expect(extractMindMapBranchBodyMarkdown(parsed, virtNode.id)).toBe("Keeps 1,000+ rows smooth.");
  });

  it("scales progressive overview folding by document size", () => {
    const mediumMarkdown = Array.from(
      { length: 8 },
      (_, index) => `## Topic ${index + 1}\n\n- Point A\n- Point B`,
    ).join("\n\n");
    const medium = buildParsedMindMapDocument("Medium Report", mediumMarkdown);
    expect(medium.totalNodeCount).toBeGreaterThan(14);
    expect(medium.recommendedFoldLevel).toBe(2);

    const hugeMarkdown = Array.from(
      { length: 16 },
      (_, index) => `## Chapter ${index + 1}\n\n- Alpha\n- Beta\n- Gamma`,
    ).join("\n\n");
    const huge = buildParsedMindMapDocument("Huge Book", hugeMarkdown);
    expect(huge.totalNodeCount).toBeGreaterThan(45);
    expect(huge.recommendedFoldLevel).toBe(1);
  });

  it("navigates branches in O(1) with arrow keys respecting two-sided growth directions", () => {
    const parsed = buildParsedMindMapDocument("System Design", REPORT_MARKDOWN);
    const [archNode, perfNode] = parsed.root.children;
    const directions = new Map<string, "left" | "right">([
      [archNode!.id, "right"],
      [archNode!.children[0]!.id, "right"],
      [perfNode!.id, "left"],
      [perfNode!.children[0]!.id, "left"],
    ]);

    const folded = new Set([perfNode!.id]);
    const directionOf = (id: string) => directions.get(id);
    const base = { root: parsed.root, indexById: parsed.indexById, foldedIds: folded, directionOf };
    expect(navigateMindMapNode({ ...base, currentId: parsed.root.id, key: "ArrowRight" })).toEqual({
      nextNodeId: archNode!.id,
    });
    expect(navigateMindMapNode({ ...base, currentId: parsed.root.id, key: "ArrowLeft" })).toEqual({
      nextNodeId: perfNode!.id,
    });
    expect(navigateMindMapNode({ ...base, currentId: perfNode!.id, key: "ArrowLeft" })).toEqual({
      nextNodeId: perfNode!.children[0]!.id,
      unfoldNodeId: perfNode!.id,
    });
    expect(navigateMindMapNode({ ...base, currentId: perfNode!.id, key: "ArrowRight" })).toEqual({
      nextNodeId: parsed.root.id,
    });
  });

  it("defaults to Knovum minimal style + balanced layout and validates persisted ids", () => {
    expect(DEFAULT_MIND_MAP_LAYOUT_ID).toBe("two-sided");
    expect(DEFAULT_MIND_MAP_THEME_ID).toBe("minimal");
    expect(isMindMapLayoutId("two-sided")).toBe(true);
    expect(isMindMapLayoutId("org-chart")).toBe(false);
    expect(isMindMapThemeId("minimal")).toBe(true);
    expect(isMindMapThemeId("classic")).toBe(true);
    expect(isMindMapThemeId("unknown")).toBe(false);

    for (const themeId of MIND_MAP_THEME_IDS) {
      const theme = resolveMindMapTheme(themeId);
      // Markmap treats font.lineHeight as pixels, never a CSS multiplier.
      expect(theme.font.lineHeight).toBeGreaterThanOrEqual(theme.font.size * 1.3);
    }
    expect(resolveMindMapTheme("minimal").tokens["mm-bg"]).toBe("#FCFCFD");
    expect(resolveMindMapTheme("cards").darkTokens?.["mm-card-bg"]).toBe("#23252A");
    expect(resolveMindMapLayout("two-sided")).toBeDefined();
    expect(resolveMindMapLayout("tree")).toBeDefined();
    expect(MIND_MAP_LAYOUT_SPACING.wrapWidth).toBe(260);
  });
});
