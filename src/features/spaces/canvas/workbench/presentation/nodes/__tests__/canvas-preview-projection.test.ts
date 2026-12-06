import { describe, expect, it } from "vitest";

import type { TiptapJsonNode } from "../../../../../model/tiptap-document";
import { PREVIEW_POLICY_BY_LEVEL, type CanvasNodePresentationContext } from "../../../../core/preview-policy";
import { projectPreviewItems } from "../canvas-preview-budget";
import { projectMarkdownPreview } from "../markdown-preview-projection";
import { projectTiptapPreview } from "../tiptap-preview-projection";
import { showsWebsitePreviewImage, showsWebsiteSummary } from "../website-projection";

const contexts = {
  compact: { viewport: PREVIEW_POLICY_BY_LEVEL.compact, mode: "preview" },
  standard: { viewport: PREVIEW_POLICY_BY_LEVEL.standard, mode: "preview" },
  full: { viewport: PREVIEW_POLICY_BY_LEVEL.full, mode: "preview" },
  interactive: { viewport: PREVIEW_POLICY_BY_LEVEL.compact, mode: "interactive" },
} as const satisfies Readonly<Record<string, CanvasNodePresentationContext>>;

describe("canvas preview projection", () => {
  it("uses the shared 3/6/12 density budget and lets interaction reveal all items", () => {
    const items = Array.from({ length: 14 }, (_, index) => index + 1);

    expect(projectPreviewItems(items, contexts.compact)).toEqual(items.slice(0, 3));
    expect(projectPreviewItems(items, contexts.standard)).toEqual(items.slice(0, 6));
    expect(projectPreviewItems(items, contexts.full)).toEqual(items.slice(0, 12));
    expect(projectPreviewItems(items, contexts.interactive)).toEqual(items);
  });

  it("keeps website hero images across mounted tiers while quieting excerpts in compact mode", () => {
    expect(showsWebsitePreviewImage(contexts.compact)).toBe(true);
    expect(showsWebsitePreviewImage(contexts.standard)).toBe(true);
    expect(showsWebsiteSummary(contexts.compact)).toBe(false);
    expect(showsWebsiteSummary(contexts.standard)).toBe(true);
    expect(showsWebsiteSummary(contexts.interactive)).toBe(true);
  });

  it("projects Tiptap at root-block boundaries without changing the source document", () => {
    const document: TiptapJsonNode = {
      type: "doc",
      content: Array.from({ length: 14 }, (_, index) => ({
        type: "paragraph",
        content: [{ type: "text", text: `Block ${index + 1}` }],
      })),
    };

    expect(projectTiptapPreview(document, contexts.compact).content).toHaveLength(3);
    expect(projectTiptapPreview(document, contexts.standard).content).toHaveLength(6);
    expect(projectTiptapPreview(document, contexts.full).content).toHaveLength(12);
    expect(projectTiptapPreview(document, contexts.interactive)).toBe(document);
    expect(document.content).toHaveLength(14);
  });

  it("does not spend the root-block budget on blank separator paragraphs", () => {
    const document: TiptapJsonNode = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "Second" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "Third" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "Fourth" }] },
      ],
    };

    expect(projectTiptapPreview(document, contexts.compact).content).toHaveLength(5);
    expect(projectTiptapPreview(document, contexts.standard).content).toHaveLength(7);
  });

  it("projects Markdown as complete root blocks rather than clipping rendered DOM lines", () => {
    const source = [
      "# Heading",
      "",
      "A paragraph with **formatting**.",
      "",
      "- first",
      "- second",
      "",
      "```ts",
      "const answer = 42;",
      "```",
      "",
      "> final block",
    ].join("\n");

    const compact = projectMarkdownPreview({ text: source }, 2);
    expect(compact.visibleBlockCount).toBe(2);
    expect(compact.remainingBlockCount).toBe(3);
    expect(compact.projectedSource).toContain("# Heading");
    expect(compact.projectedSource).toContain("A paragraph with **formatting**.");
    expect(compact.projectedSource).not.toContain("- first");

    const standard = projectMarkdownPreview({ text: source }, 4);
    expect(standard.visibleBlockCount).toBe(4);
    expect(standard.remainingBlockCount).toBe(1);
    expect(standard.projectedSource).toContain("const answer = 42;");
    expect(standard.projectedSource).not.toContain("> final block");
  });
  it("bounds a single enormous nested block while interactive mode retains the canonical document", () => {
    const document: TiptapJsonNode = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: Array.from({ length: 1000 }, () => ({
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text: "x".repeat(1000) }] }],
          })),
        },
      ],
    };
    const preview = projectTiptapPreview(document, contexts.compact);
    expect(JSON.stringify(preview).length).toBeLessThan(4000);
    expect(document.content![0]!.content).toHaveLength(1000);
    expect(projectTiptapPreview(document, contexts.interactive)).toBe(document);
    const payload = { text: "```ts\n" + "const answer = 42;\n".repeat(10000) + "```" };
    const markdown = projectMarkdownPreview(payload, 2);
    expect(markdown.projectedSource.length).toBeLessThanOrEqual(2048);
    expect(markdown.truncated).toBe(true);
    expect(projectMarkdownPreview(payload, 2)).toBe(markdown);
  });

  it("preserves Markdown text faithfully without stripping markers or mutilating punctuation", () => {
    const preview = projectMarkdownPreview(
      { text: "# Report\n\nEmma Watson discussed merchandise [C5][C43]. Literal `[C5]` stays." },
      4,
    );
    expect(preview.projectedSource).toBe(
      "# Report\n\nEmma Watson discussed merchandise [C5][C43]. Literal `[C5]` stays.",
    );
  });
});
