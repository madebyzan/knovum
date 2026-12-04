import { describe, expect, it } from "vitest";

import { createSpaceNode } from "../../canvas/node";
import { mirrorNotes } from "../mirror-notes";

const note = createSpaceNode(
  {
    kind: "note",
    title: "Synthesis",
    tags: ["draft"],
    plainText: "Summary",
    tiptapContent: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Summary" }] }],
    },
  },
  { x: 0, y: 0 },
  "note",
);
const markdown = createSpaceNode(
  { kind: "markdown", title: "Plan", text: "# Plan\n\n- ship" },
  { x: 0, y: 0 },
  "markdown",
);
const website = createSpaceNode(
  { kind: "website", title: "Docs", url: "https://example.com" },
  { x: 0, y: 0 },
  "website",
);

describe("Space mirror notes", () => {
  it("mirrors every canvas text node with its metadata and content", () => {
    const notes = mirrorNotes(
      {
        nodes: [
          { id: "note", type: "text", text: "Synthesis\n\nSummary", x: 0, y: 0, width: 200, height: 100 },
          { id: "markdown", type: "text", text: "Plan", x: 0, y: 0, width: 200, height: 100 },
          { id: "website", type: "link", url: "https://example.com", x: 0, y: 0, width: 200, height: 100 },
        ],
      },
      [note, markdown, website],
    );

    expect(notes).toEqual([
      { id: "note", kind: "note", title: "Synthesis", tags: ["draft"], text: "Summary" },
      { id: "markdown", kind: "markdown", title: "Plan", tags: [], text: "# Plan\n\n- ship" },
    ]);
  });

  it("skips nodes the canvas does not show as text", () => {
    expect(mirrorNotes({}, [note])).toEqual([]);
  });
});
