// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";

import { createSpaceTiptapExtensions } from "../tiptap-extensions";
import {
  removeGroupImage,
  reorderGroupImage,
  splitImageGroupIntoParagraphs,
} from "../tiptap-image-group-actions";
import {
  appendImagesBesideSingleImage,
  appendImagesIntoGroup,
  convertImageToEditorialSplit,
  findMergeableImageRun,
  mergeAdjacentImagesIntoGroup,
  unwrapEditorialSplit,
} from "../tiptap-image-layout-actions";

function createTestEditor(markdown?: string) {
  const editor = new Editor({
    extensions: createSpaceTiptapExtensions(
      "",
      () => undefined,
      () => undefined,
    ),
  });
  if (markdown !== undefined) editor.commands.setContent(markdown, { contentType: "markdown" });
  return editor;
}

function firstBlock(editor: Editor) {
  return editor.getJSON().content![0]!;
}

describe("tiptap imageGroup auto-grouping and directive round-trip", () => {
  it("auto-groups consecutive standard markdown images and serializes back without ::: wrapper", () => {
    const editor = createTestEditor(
      "![Step 1](https://example.com/1.png)\n\n![Step 2](https://example.com/2.png)\n\n![Step 3](https://example.com/3.png)",
    );
    const json = editor.getJSON();
    expect(json.content?.[0]?.type).toBe("imageGroup");
    expect(json.content?.[0]?.attrs?.layout).toBe("auto");
    expect(json.content?.[0]?.content).toHaveLength(3);

    const out = editor.getMarkdown();
    expect(out).not.toContain(":::gallery");
    expect(out).toContain("![Step 1](https://example.com/1.png)");
    expect(out).toContain("![Step 3](https://example.com/3.png)");
    editor.destroy();
  });

  it("parses and round-trips explicit :::gallery{layout=...} directives", () => {
    const md =
      ':::gallery{layout="compare"}\n![Before](https://example.com/a.png)\n\n![After](https://example.com/b.png)\n:::';
    const editor = createTestEditor(md);
    const json = editor.getJSON();
    expect(json.content?.[0]?.type).toBe("imageGroup");
    expect(json.content?.[0]?.attrs?.layout).toBe("compare");
    expect(json.content?.[0]?.content).toHaveLength(2);

    const out = editor.getMarkdown();
    expect(out).toContain(':::gallery{layout="compare"}');
    expect(out).toContain("![Before](https://example.com/a.png)");
    expect(out).toContain("![After](https://example.com/b.png)");
    expect(out.trim().endsWith(":::")).toBe(true);
    editor.destroy();
  });

  it("supports reordering, unwrapping when reduced to one image, and splitting with paragraphs", () => {
    const editor = createTestEditor(
      "![First](https://example.com/1.png)\n\n![Second](https://example.com/2.png)",
    );
    expect(reorderGroupImage(editor, () => 0, 0, 1)).toBe(true);
    expect(editor.state.doc.firstChild?.firstChild?.attrs.alt).toBe("Second");

    expect(splitImageGroupIntoParagraphs(editor, () => 0)).toBe(true);
    expect(
      editor
        .getJSON()
        .content?.slice(0, 3)
        .map((node) => node.type),
    ).toEqual(["image", "paragraph", "image"]);
    editor.destroy();

    const editor2 = createTestEditor(
      "![First](https://example.com/1.png)\n\n![Second](https://example.com/2.png)",
    );
    expect(removeGroupImage(editor2, () => 0, 0)).toBe(true);
    expect(editor2.getJSON().content?.[0]?.type).toBe("image");
    editor2.destroy();
  });

  it("merges consecutive images separated by empty paragraphs back into a gallery", () => {
    const editor = createTestEditor(
      "![First](https://example.com/1.png)\n\n![Second](https://example.com/2.png)",
    );
    expect(splitImageGroupIntoParagraphs(editor, () => 0)).toBe(true);
    expect(findMergeableImageRun(editor.state.doc, 0)?.images).toHaveLength(2);

    expect(mergeAdjacentImagesIntoGroup(editor, () => 0)).toBe(true);
    expect(editor.getJSON().content?.[0]?.type).toBe("imageGroup");
    expect(editor.getJSON().content?.[0]?.content).toHaveLength(2);
    editor.destroy();
  });

  it("converts a single image into a rich-text editorial split, round-trips :::split markdown, and unwraps losslessly", () => {
    const editor = createTestEditor("![Hero | Rich overview](https://example.com/hero.png)");
    expect(convertImageToEditorialSplit(editor, () => 0, "left")).toBe(true);
    const created = firstBlock(editor);
    expect(created.type).toBe("editorialSplit");
    expect(created.attrs!.side).toBe("left");
    expect(created.content).toHaveLength(2);

    const serialized = editor.getMarkdown();
    expect(serialized).toContain(':::split{side="left"}');
    expect(serialized).toContain("### Hero");
    expect(serialized).toContain("Rich overview");

    const reparsed = createTestEditor(serialized);
    expect(firstBlock(reparsed).type).toBe("editorialSplit");
    expect(firstBlock(reparsed).attrs!.src).toBe("https://example.com/hero.png");
    expect(firstBlock(reparsed).content).toHaveLength(2);
    reparsed.destroy();

    expect(unwrapEditorialSplit(editor, () => 0)).toBe(true);
    expect(
      editor
        .getJSON()
        .content!.slice(0, 3)
        .map((node) => node.type),
    ).toEqual(["image", "heading", "paragraph"]);
    editor.destroy();
  });

  it("appends into explicit image groups and supports adding beside a standalone image", () => {
    const grouped = createTestEditor(
      ':::gallery{layout="media-left"}\n![One](https://example.com/1.png)\n\n![Two](https://example.com/2.png)\n:::',
    );
    expect(
      appendImagesIntoGroup(grouped, () => 0, [
        { type: "image", attrs: { src: "https://example.com/3.png", alt: "Three", assetPath: "" } },
      ]),
    ).toBe(true);
    expect(firstBlock(grouped).content).toHaveLength(3);
    expect(firstBlock(grouped).attrs!.layout).toBe("media-left");
    grouped.destroy();

    const single = createTestEditor("![Solo](https://example.com/solo.png)");
    expect(
      appendImagesBesideSingleImage(single, () => 0, [
        { type: "image", attrs: { src: "https://example.com/next.png", alt: "Next", assetPath: "" } },
      ]),
    ).toBe(true);
    expect(firstBlock(single).type).toBe("imageGroup");
    expect(firstBlock(single).content).toHaveLength(2);
    single.destroy();
  });
});
