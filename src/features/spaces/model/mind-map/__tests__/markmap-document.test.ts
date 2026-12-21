import { describe, expect, it } from "vitest";

import { buildParsedMarkmapDocument, extractMarkmapSubtreeMarkdown } from "../markmap-document";
import {
  MARKMAP_THEME_ORDER,
  resolveKnovumMarkmapLayout,
  resolveKnovumMarkmapLayoutMetrics,
  resolveKnovumMarkmapTheme,
} from "../markmap-theme";

const REPORT_MARKDOWN = [
  "## Architecture",
  "",
  "Core layered boundaries.",
  "",
  "- Pure L0 models",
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
  it("roots title-less Knovum Markdown at the document title while keeping headings and lists", () => {
    const parsed = buildParsedMarkmapDocument("System Design", REPORT_MARKDOWN);
    const rootEntry = parsed.indexById.get(parsed.root.id);
    expect(rootEntry?.label).toBe("System Design");
    expect(rootEntry?.isRoot).toBe(true);
    expect(parsed.root.children).toHaveLength(2);

    const archNode = parsed.root.children[0]!;
    const archEntry = parsed.indexById.get(archNode.id);
    expect(archEntry?.label).toBe("Architecture");
    expect(archEntry?.headingIndex).toBe(0);
    expect(archEntry?.notesCount).toBe(1);
    expect(archNode.children).toHaveLength(2);

    const perfNode = parsed.root.children[1]!;
    expect(parsed.indexById.get(perfNode.id)?.headingIndex).toBe(1);
    expect(parsed.indexById.get(perfNode.children[0]!.id)?.headingIndex).toBe(2);
  });

  it("extracts the exact Markdown subtree of a single chosen branch", () => {
    const parsed = buildParsedMarkmapDocument("System Design", REPORT_MARKDOWN);
    const archNode = parsed.root.children[0]!;
    const extracted = extractMarkmapSubtreeMarkdown(parsed, archNode.id);
    expect(extracted?.title).toBe("Architecture");
    expect(extracted?.markdown).toContain("## Architecture");
    expect(extracted?.markdown).toContain("- Pure L0 models");
    expect(extracted?.markdown).toContain("- L3 presentation views");
    expect(extracted?.markdown).not.toContain("## Performance");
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
