import { describe, expect, it } from "vitest";

import {
  buildCaptureContent,
  detectCaptureKind,
  detectCodeLanguage,
  extractInlineTags,
  extractPrimaryUrl,
} from "../quick-capture-classifier";

describe("quick-capture-classifier", () => {
  it("extracts inline tags including CJK while preserving hex colors and headings", () => {
    const result = extractInlineTags("Review #rust #架构设计 with color #ff00aa");
    expect(result.tags).toEqual(["rust", "架构设计"]);
    expect(result.cleanedText).toBe("Review with color #ff00aa");
  });

  it("classifies standalone URLs as webpage", () => {
    expect(detectCaptureKind("https://example.com/article", undefined, [])).toBe("webpage");
    expect(buildCaptureContent("https://example.com/article")).toEqual({
      type: "webpage",
      url: "https://example.com/article",
      canonicalUrl: null,
      pageTitle: null,
      siteName: null,
      description: null,
      contentPreview: null,
      sections: [],
    });
    expect(extractPrimaryUrl("Check https://example.com/a?x=1 later")).toBe("https://example.com/a?x=1");
  });

  it("classifies fenced and multi-line code snippets with language detection", () => {
    const fenced = "```rust\npub fn add(a: i32, b: i32) -> i32 {\n  a + b\n}\n```";
    expect(detectCaptureKind(fenced, undefined, [])).toBe("code");
    expect(buildCaptureContent(fenced)).toEqual({
      type: "code",
      code: "pub fn add(a: i32, b: i32) -> i32 {\n  a + b\n}",
      language: "rust",
      fileName: null,
    });
    expect(detectCodeLanguage("SELECT id FROM spaces WHERE archived_at IS NULL")).toBe("sql");
  });

  it("classifies blockquotes as selections and preserves sourceApp", () => {
    expect(detectCaptureKind("> Key insight from paper", undefined, [])).toBe("selection");
    expect(buildCaptureContent("> Key insight from paper", "Safari")).toEqual({
      type: "selection",
      text: "Key insight from paper",
      sourceUrl: null,
      sourceTitle: "Safari",
      note: null,
    });
  });

  it("prioritizes attached files and images over text classification", () => {
    expect(detectCaptureKind("caption", undefined, [{ filePath: "/tmp/a.pdf", fileName: "a.pdf" }])).toBe(
      "file",
    );
    expect(
      detectCaptureKind(
        "caption",
        { base64Data: "data:image/png;base64,AA==", contentType: "image/png", fileName: "a.png" },
        [],
      ),
    ).toBe("image");
  });
});
