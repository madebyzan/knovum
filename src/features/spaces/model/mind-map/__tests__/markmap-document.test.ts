import { describe, expect, it } from "vitest";

import {
  buildParsedMarkmapDocument,
  extractMarkmapBranchBodyMarkdown,
  extractMarkmapSubtreeMarkdown,
} from "../markmap-document";
import {
  MARKMAP_THEME_ORDER,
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
  it("roots title-less Markdown at the document title, strips canvas citations, and builds breadcrumbs", () => {
    const parsed = buildParsedMarkmapDocument("System Design", REPORT_MARKDOWN);
    expect(parsed.indexById.get(parsed.root.id)).toMatchObject({
      label: "System Design",
      isRoot: true,
      breadcrumbs: [],
    });
    expect(parsed.root.children).toHaveLength(2);

    const archNode = parsed.root.children[0]!;
    expect(parsed.indexById.get(archNode.id)).toMatchObject({
      label: "Architecture",
      headingIndex: 0,
      notesCount: 1,
      childCount: 2,
    });
    expect(parsed.indexById.get(archNode.children[0]!.id)).toMatchObject({
      label: "Pure L0 models",
      breadcrumbs: ["Architecture"],
    });

    const perfNode = parsed.root.children[1]!;
    expect(parsed.indexById.get(perfNode.id)).toMatchObject({ headingIndex: 1 });
    expect(parsed.indexById.get(perfNode.children[0]!.id)).toMatchObject({
      headingIndex: 2,
      breadcrumbs: ["Performance"],
    });
  });

  it("extracts full subtree Markdown for canvas promotion and clean body Markdown for branch inspection", () => {
    const parsed = buildParsedMarkmapDocument("System Design", REPORT_MARKDOWN);
    const archNode = parsed.root.children[0]!;
    const extracted = extractMarkmapSubtreeMarkdown(parsed, archNode.id);
    expect(extracted?.title).toBe("Architecture");
    expect(extracted?.markdown).toContain("## Architecture");
    expect(extracted?.markdown).toContain("Core layered boundaries [C1].");
    expect(extracted?.markdown).not.toContain("## Performance");

    const headingBody = extractMarkmapBranchBodyMarkdown(parsed, archNode.id);
    expect(headingBody).not.toContain("## Architecture");
    expect(headingBody).toContain("Core layered boundaries [C1].");
    expect(headingBody).toContain("- Pure L0 models [C2]");

    const leafBulletNode = archNode.children[1]!;
    const leafBody = extractMarkmapBranchBodyMarkdown(parsed, leafBulletNode.id);
    expect(leafBody).toBe("L3 presentation views");
  });

  it("enables progressive overview folding on large documents", () => {
    const largeMarkdown = Array.from(
      { length: 8 },
      (_, index) => `## Topic ${index + 1}\n\n- Point A\n- Point B`,
    ).join("\n\n");
    const parsed = buildParsedMarkmapDocument("Large Report", largeMarkdown);
    expect(parsed.totalNodeCount).toBeGreaterThan(14);
    expect(parsed.recommendedFoldLevel).toBe(2);
  });

  it("resolves all curated Knovum Markmap themes and layouts with pixel line-height metrics", () => {
    for (const themeId of MARKMAP_THEME_ORDER) {
      const theme = resolveKnovumMarkmapTheme(themeId);
      // Markmap treats font.lineHeight as pixels, never a CSS multiplier.
      expect(theme.font.lineHeight).toBeGreaterThanOrEqual(theme.font.size * 1.3);
    }
    expect(resolveKnovumMarkmapTheme("classic").tokens["mm-bg"]).toBe("#FCFCFD");
    expect(resolveKnovumMarkmapTheme("cards").darkTokens?.["mm-card-bg"]).toBe("#23252A");
    expect(resolveKnovumMarkmapTheme("minimal").name).toBe("minimal");
    expect(resolveKnovumMarkmapLayout("two-sided")).toBeDefined();
    expect(resolveKnovumMarkmapLayout("tree")).toBeDefined();
    expect(resolveKnovumMarkmapLayout("org-chart")).toBeDefined();
    expect(resolveKnovumMarkmapLayoutMetrics("org-chart").wrapWidth).toBeLessThan(
      resolveKnovumMarkmapLayoutMetrics("two-sided").wrapWidth,
    );
  });
});
