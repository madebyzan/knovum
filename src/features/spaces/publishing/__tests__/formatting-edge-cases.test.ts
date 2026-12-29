import { describe, expect, it } from "vitest";

import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength } from "../destinations/destination-spec";
import { convertLatexMathToUnicode } from "../formatting/latex-to-unicode";
import { markdownToCleanPlainText } from "../formatting/plain-text";
import { extractPlatformInitialBody } from "../formatting/platform-content";
import { renderStyledPublishHtml } from "../formatting/rich-html";
import { parseStructuredSocialPost, splitIntoThreadSegments } from "../formatting/thread-splitter";

describe("publishing formatting edge cases", () => {
  it("renders nested lists with custom start numbers and nested blockquotes cleanly", () => {
    const html = renderStyledPublishHtml({
      markdown: ["3. Third", "   - Child A", "   - Child B", "4. Fourth", "", "> Outer", "> > Inner"].join(
        "\n",
      ),
    });
    expect(html).toContain(">3.</span>");
    expect(html).toContain(">4.</span>");
    expect(html).toContain("Child A");
    expect(html).toContain("Inner");
  });

  it("handles nested LaTeX fractions/roots and multi-line display math blocks", () => {
    expect(convertLatexMathToUnicode("$\\frac{\\frac{a}{b}}{c} + \\sqrt{\\sqrt{x}}$")).toBe(
      "(a / b) / c + √√x",
    );
    const multiMath = renderStyledPublishHtml({
      markdown: "$$a + b\n= c$$",
      capabilities: getPlatformSpec("wechat_official").capabilities,
    });
    expect(multiMath).toContain("a + b = c");
  });

  it("preserves fenced code delimiters and arithmetic while stripping strikethrough and linked images", () => {
    const codePreserved = extractPlatformInitialBody(
      "```yaml\n---\nkey: 1\n```\n\n---",
      getPlatformSpec("juejin"),
    );
    expect(codePreserved).toContain("---\nkey: 1");

    const plain = markdownToCleanPlainText(
      "Compute 2 * 3 = 6 * 1 and ~~old~~ [![pic](a.png)](https://example.com).",
      [],
      getPlatformSpec("xiaohongshu").capabilities,
    );
    expect(plain).toContain("2 * 3 = 6 * 1");
    expect(plain).toContain("old");
    expect(plain).not.toContain("~~");
    expect(plain).not.toContain("https://example.com");
  });

  it("parses CRLF structured AI responses and keeps >=10 X thread segments within 280 weighted chars", () => {
    const parsed = parseStructuredSocialPost(
      "===TITLE===  \r\nHello\r\n===BODY===\r\nWorld\r\n===THREAD===\r\nOne\r\n---TWEET---  \r\nTwo",
    );
    expect(parsed.title).toBe("Hello");
    expect(parsed.bodyMarkdown).toBe("World");
    expect(parsed.threadTexts).toEqual(["One", "Two"]);

    const longThread = Array.from(
      { length: 24 },
      (_, i) => `Section ${i + 1}: ${"word ".repeat(34).trim()}.`,
    ).join("\n\n");
    const segments = splitIntoThreadSegments(longThread);
    expect(segments.length).toBeGreaterThanOrEqual(10);
    const xSpec = getPlatformSpec("x");
    for (const seg of segments) {
      expect(measurePlatformTextLength(seg.text, xSpec)).toBeLessThanOrEqual(280);
    }
  });
});
