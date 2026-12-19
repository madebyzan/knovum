// @vitest-environment happy-dom

import { Markdown } from "@tiptap/markdown";
import { StarterKit } from "@tiptap/starter-kit";
import { Editor } from "@tiptap/vue-3";
import { describe, expect, it } from "vitest";

import { didNodeWikiLinksChange } from "../../model/knowledge/wikilink-target";
import type { SpaceNodePayload } from "../../model/nodes/node-payload";
import { canvasTextHtml } from "../../rich-text/canvas-text-html";
import {
  createWikiLinkExtension,
  formatWikiLinkDisplay,
  serializeWikiLinkMarkdown,
  type WikiLinkSchemaResolvers,
} from "../../rich-text/tiptap-wikilink";
import { revealKnowledgeInEditor } from "../tiptap-locator";

function createEditor(content: string, resolvers?: WikiLinkSchemaResolvers) {
  return new Editor({
    extensions: [
      StarterKit,
      createWikiLinkExtension("static", undefined, resolvers),
      Markdown.configure({ markedOptions: { gfm: true } }),
    ],
    content,
    contentType: "markdown",
  });
}

describe("wikiLink Tiptap extension", () => {
  it("parses and round-trips [[Title]] and [[Title|Alias]] through Markdown", () => {
    const editor = createEditor("See [[Architecture]] and [[Design Spec|the spec]].", {
      resolveTitleToNodeId: (title) => (title === "Architecture" ? "node-arch" : null),
    });
    try {
      const paragraph = editor.getJSON().content?.[0];
      const links = (paragraph?.content ?? []).filter((node) => node.type === "wikiLink" && "attrs" in node);
      expect(links).toHaveLength(2);
      expect(links[0] && "attrs" in links[0] ? links[0].attrs : undefined).toEqual({
        targetNodeId: "node-arch",
        targetTitle: "Architecture",
        alias: null,
      });
      expect(links[1] && "attrs" in links[1] ? links[1].attrs : undefined).toEqual({
        targetNodeId: null,
        targetTitle: "Design Spec",
        alias: "the spec",
      });
      expect(editor.getMarkdown().trim()).toBe("See [[Architecture]] and [[Design Spec|the spec]].");
    } finally {
      editor.destroy();
    }
  });

  it("uses live resolved title on serialization when target node is renamed", () => {
    let liveTitle = "Original Title";
    const editor = createEditor("Refer to [[Original Title]].", {
      resolveTitleToNodeId: () => "node-1",
      resolveLiveTitle: (nodeId) => (nodeId === "node-1" ? liveTitle : null),
    });
    try {
      liveTitle = "Renamed Title";
      expect(editor.getMarkdown().trim()).toBe("Refer to [[Renamed Title]].");
      expect(
        formatWikiLinkDisplay(
          { targetNodeId: "node-1", targetTitle: "Original Title", alias: null },
          liveTitle,
        ),
      ).toBe("Renamed Title");
      expect(
        serializeWikiLinkMarkdown(
          { targetNodeId: "node-1", targetTitle: "Original Title", alias: "Alias" },
          liveTitle,
        ),
      ).toBe("[[Renamed Title|Alias]]");
    } finally {
      editor.destroy();
    }
  });

  it("ignores [[...]] inside inline code and fenced code blocks", () => {
    const editor = createEditor("Keep `[[NotALink]]` literal.\n\n```md\n[[AlsoLiteral]]\n```\n");
    try {
      const json = JSON.stringify(editor.getJSON());
      expect(json).not.toContain('"type":"wikiLink"');
    } finally {
      editor.destroy();
    }
  });

  it("locates paragraphs containing inline wikiLink atoms when navigating from backlinks", () => {
    const editor = createEditor("First paragraph.\n\nSee [[Architecture]] for details.");
    try {
      const found = revealKnowledgeInEditor(editor, {
        sourceRevision: "node1:current",
        location: { kind: "markdown" },
        quote: { exact: "See Architecture for details." },
      });
      expect(found).toBe(true);
      expect(editor.state.selection.from).toBeGreaterThan(18);
    } finally {
      editor.destroy();
    }
  });

  it("preserves inline wikiLink display text in editor.getText() without injecting newlines", () => {
    const editor = createEditor("See [[Architecture|Arch]] today.", {
      resolveTitleToNodeId: () => "node-arch",
    });
    try {
      expect(editor.getText({ blockSeparator: "\n" })).toBe("See Arch today.");
    } finally {
      editor.destroy();
    }
  });

  it("live-resolves renamed, missing, and newly matched wikiLinks in canvasTextHtml", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "wikiLink", attrs: { targetNodeId: "n1", targetTitle: "Old", alias: null } },
            { type: "text", text: " / " },
            { type: "wikiLink", attrs: { targetNodeId: "gone", targetTitle: "Deleted", alias: null } },
            { type: "text", text: " / " },
            { type: "wikiLink", attrs: { targetNodeId: null, targetTitle: "Draft", alias: null } },
          ],
        },
      ],
    };
    const html = canvasTextHtml(doc, "note", {
      resolveById: (id) => (id === "n1" ? { title: "Renamed" } : undefined),
      resolveByTitle: (title) => (title === "Draft" ? { title: "Draft" } : undefined),
    });
    expect(html).toContain('data-wikilink-state="resolved"');
    expect(html).toContain(">Renamed</span>");
    expect(html).toContain('data-wikilink-state="missing"');
    expect(html).toContain(">Draft</span>");
  });

  it("only flags WikiLink changes when titles or link signatures actually change", () => {
    const base = { kind: "markdown", title: "Doc", text: "See [[Alpha]] here." } as SpaceNodePayload;
    const proseEdit = {
      kind: "markdown",
      title: "Doc",
      text: "See [[Alpha]] here. More prose.",
    } as SpaceNodePayload;
    const linkEdit = {
      kind: "markdown",
      title: "Doc",
      text: "See [[Alpha]] and [[Beta]].",
    } as SpaceNodePayload;
    const titleEdit = {
      kind: "markdown",
      title: "Doc v2",
      text: "See [[Alpha]] here.",
    } as SpaceNodePayload;

    expect(didNodeWikiLinksChange(base, proseEdit)).toBe(false);
    expect(didNodeWikiLinksChange(base, linkEdit)).toBe(true);
    expect(didNodeWikiLinksChange(base, titleEdit)).toBe(true);
  });

  it("parses [label](knovum-node://<nodeId>) into a native wikiLink bound to targetNodeId", () => {
    const editor = createEditor(
      "Compare [Intro Note](knovum-node://node-42) and [Design](knovum-node://node-99).",
      {
        resolveLiveTitle: (nodeId) =>
          nodeId === "node-42" ? "Introduction" : nodeId === "node-99" ? "Design" : null,
      },
    );
    try {
      const paragraph = editor.getJSON().content?.[0];
      const links = (paragraph?.content ?? []).filter((node) => node.type === "wikiLink" && "attrs" in node);
      expect(links).toHaveLength(2);
      expect(links[0] && "attrs" in links[0] ? links[0].attrs : undefined).toEqual({
        targetNodeId: "node-42",
        targetTitle: "Introduction",
        alias: "Intro Note",
      });
      expect(links[1] && "attrs" in links[1] ? links[1].attrs : undefined).toEqual({
        targetNodeId: "node-99",
        targetTitle: "Design",
        alias: null,
      });
    } finally {
      editor.destroy();
    }
  });

  it("preserves [label](knovum-node://<nodeId>) on Markdown round-trip for ambiguous or delimited titles", () => {
    const editor = createEditor(
      "Compare [Summary](knovum-node://node-dup-2) and [Spec v2](knovum-node://node-bracket).",
      {
        resolveLiveTitle: (nodeId) =>
          nodeId === "node-dup-2" ? "Summary" : nodeId === "node-bracket" ? "Spec [v2]" : null,
        resolveTitleToNodeId: () => null,
      },
    );
    try {
      const serialized = editor.getMarkdown();
      expect(serialized).toContain("[Summary](knovum-node://node-dup-2)");
      expect(serialized).toContain("[Spec v2](knovum-node://node-bracket)");
    } finally {
      editor.destroy();
    }
  });
});
