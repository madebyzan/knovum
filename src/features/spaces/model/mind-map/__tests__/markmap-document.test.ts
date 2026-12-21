import { describe, expect, it } from "vitest";

import { buildParsedMarkmapDocument, extractMarkmapBranchBodyMarkdown } from "../markmap-document";
import { navigateMarkmapNode } from "../markmap-navigation";
import {
  DEFAULT_MARKMAP_LAYOUT_ID,
  DEFAULT_MARKMAP_THEME_ID,
  isKnovumMarkmapLayoutId,
  isKnovumMarkmapThemeId,
  MARKMAP_THEME_IDS,
  resolveKnovumMarkmapLayout,
  resolveKnovumMarkmapLayoutMetrics,
  resolveKnovumMarkmapTheme,
} from "../markmap-theme";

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

describe("markmap document model", () => {
  it("roots title-less Markdown, strips canvas citations, tracks ancestor headings, and flags inspector content", () => {
    const parsed = buildParsedMarkmapDocument("System Design", REPORT_MARKDOWN);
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
    const parsed = buildParsedMarkmapDocument("System Design", REPORT_MARKDOWN);
    const archNode = parsed.root.children[0]!;
    const headingBody = extractMarkmapBranchBodyMarkdown(parsed, archNode.id);
    expect(headingBody).not.toContain("## Architecture");
    expect(headingBody).toContain("Core layered boundaries [C1].");
    expect(headingBody).toContain("- Pure L0 models [C2]");

    const leafBulletNode = archNode.children[1]!;
    expect(extractMarkmapBranchBodyMarkdown(parsed, leafBulletNode.id)).toBe("L3 presentation views");
  });

  it("scales progressive overview folding by document size", () => {
    const mediumMarkdown = Array.from(
      { length: 8 },
      (_, index) => `## Topic ${index + 1}\n\n- Point A\n- Point B`,
    ).join("\n\n");
    const medium = buildParsedMarkmapDocument("Medium Report", mediumMarkdown);
    expect(medium.totalNodeCount).toBeGreaterThan(14);
    expect(medium.recommendedFoldLevel).toBe(2);

    const hugeMarkdown = Array.from(
      { length: 16 },
      (_, index) => `## Chapter ${index + 1}\n\n- Alpha\n- Beta\n- Gamma`,
    ).join("\n\n");
    const huge = buildParsedMarkmapDocument("Huge Book", hugeMarkdown);
    expect(huge.totalNodeCount).toBeGreaterThan(45);
    expect(huge.recommendedFoldLevel).toBe(1);
  });

  it("navigates branches with arrow keys respecting two-sided growth directions", () => {
    const parsed = buildParsedMarkmapDocument("System Design", REPORT_MARKDOWN);
    const [archNode, perfNode] = parsed.root.children;
    const directions = new Map<string, "left" | "right">([
      [archNode!.id, "right"],
      [archNode!.children[0]!.id, "right"],
      [perfNode!.id, "left"],
      [perfNode!.children[0]!.id, "left"],
    ]);

    const folded = new Set([perfNode!.id]);
    const directionOf = (id: string) => directions.get(id);
    expect(
      navigateMarkmapNode({
        root: parsed.root,
        currentId: parsed.root.id,
        key: "ArrowRight",
        foldedIds: folded,
        directionOf,
      }),
    ).toEqual({ nextNodeId: archNode!.id });
    expect(
      navigateMarkmapNode({
        root: parsed.root,
        currentId: parsed.root.id,
        key: "ArrowLeft",
        foldedIds: folded,
        directionOf,
      }),
    ).toEqual({ nextNodeId: perfNode!.id });
    expect(
      navigateMarkmapNode({
        root: parsed.root,
        currentId: perfNode!.id,
        key: "ArrowLeft",
        foldedIds: folded,
        directionOf,
      }),
    ).toEqual({ nextNodeId: perfNode!.children[0]!.id, unfoldNodeId: perfNode!.id });
    expect(
      navigateMarkmapNode({
        root: parsed.root,
        currentId: perfNode!.id,
        key: "ArrowRight",
        foldedIds: folded,
        directionOf,
      }),
    ).toEqual({ nextNodeId: parsed.root.id });
  });

  it("defaults to Knovum minimal style + balanced layout and validates persisted ids", () => {
    expect(DEFAULT_MARKMAP_LAYOUT_ID).toBe("two-sided");
    expect(DEFAULT_MARKMAP_THEME_ID).toBe("minimal");
    expect(isKnovumMarkmapLayoutId("two-sided")).toBe(true);
    expect(isKnovumMarkmapLayoutId("org-chart")).toBe(false);
    expect(isKnovumMarkmapThemeId("minimal")).toBe(true);
    expect(isKnovumMarkmapThemeId("classic")).toBe(true);
    expect(isKnovumMarkmapThemeId("unknown")).toBe(false);

    for (const themeId of MARKMAP_THEME_IDS) {
      const theme = resolveKnovumMarkmapTheme(themeId);
      // Markmap treats font.lineHeight as pixels, never a CSS multiplier.
      expect(theme.font.lineHeight).toBeGreaterThanOrEqual(theme.font.size * 1.3);
    }
    expect(resolveKnovumMarkmapTheme("minimal").tokens["mm-bg"]).toBe("#FCFCFD");
    expect(resolveKnovumMarkmapTheme("cards").darkTokens?.["mm-card-bg"]).toBe("#23252A");
    expect(resolveKnovumMarkmapLayout("two-sided")).toBeDefined();
    expect(resolveKnovumMarkmapLayout("tree")).toBeDefined();
    expect(resolveKnovumMarkmapLayoutMetrics("two-sided").wrapWidth).toBe(260);
  });
});
