import { mergeAttributes, Node, nodeInputRule, type MarkdownToken } from "@tiptap/core";
import { VueNodeViewRenderer } from "@tiptap/vue-3";
import type { Component } from "vue";

const TOC_LINE_START = /^[ \t]*(?:\[\[toc\]\]|\[toc\])[ \t]*(?:\r?\n|$)/im;
const TOC_BLOCK_PATTERN = /^[ \t]*(?:\[\[toc\]\]|\[toc\])[ \t]*(?:\r?\n|$)/i;
const TOC_INPUT_RULE = /^(?:\[\[toc\]\]|\[toc\])\s$/i;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableOfContents: {
      insertTableOfContents: () => ReturnType;
    };
  }
}

export function createTableOfContentsExtension(mode: "interactive" | "static", nodeView?: Component) {
  const interactive = mode === "interactive";
  return Node.create({
    name: "tableOfContents",
    group: "block",
    atom: true,
    selectable: true,
    draggable: true,

    parseHTML() {
      return [{ tag: 'nav[data-type="table-of-contents"]' }];
    },

    renderHTML({ HTMLAttributes }) {
      return ["nav", mergeAttributes({ "data-type": "table-of-contents" }, HTMLAttributes)];
    },

    addCommands() {
      return {
        insertTableOfContents:
          () =>
          ({ commands }) =>
            commands.insertContent([{ type: this.name }, { type: "paragraph" }]),
      };
    },

    addInputRules() {
      return [
        nodeInputRule({
          find: TOC_INPUT_RULE,
          type: this.type,
        }),
      ];
    },

    markdownTokenizer: {
      name: "tableOfContents",
      level: "block",
      start(src: string) {
        return src.match(TOC_LINE_START)?.index ?? -1;
      },
      tokenize(src) {
        const match = TOC_BLOCK_PATTERN.exec(src);
        if (!match) return undefined;
        return {
          type: "tableOfContents",
          raw: match[0],
        } as MarkdownToken;
      },
    },

    parseMarkdown(_token, helpers) {
      return helpers.createNode("tableOfContents");
    },

    renderMarkdown() {
      return "[TOC]";
    },

    ...(interactive && nodeView ? { addNodeView: () => VueNodeViewRenderer(nodeView) } : {}),
  });
}
