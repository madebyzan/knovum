import { mergeAttributes, Node, wrappingInputRule, type JSONContent, type MarkdownToken } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { VueNodeViewRenderer } from "@tiptap/vue-3";
import type { Component } from "vue";

const DETAILS_START = /^<details(?:\s+open)?\s*>/im;
const DETAILS_BLOCK =
  /^<details(\s+open)?\s*>\s*(?:<summary>([\s\S]*?)<\/summary>)?([\s\S]*?)<\/details>(?:\r?\n|$)/i;
const TOGGLE_INPUT_RULE = /^>>\s$/;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    toggleBlock: {
      setToggleBlock: (summary?: string) => ReturnType;
      toggleToggleBlock: (summary?: string) => ReturnType;
    };
  }
}

export function createToggleBlockExtension(mode: "interactive" | "static", nodeView?: Component) {
  const interactive = mode === "interactive";
  return Node.create({
    name: "toggleBlock",
    group: "block",
    content: "block+",
    defining: true,

    addAttributes() {
      return {
        summary: {
          default: "",
          parseHTML: (el) =>
            el.getAttribute("data-summary") ??
            el.querySelector(":scope > summary")?.textContent?.trim() ??
            "",
          renderHTML: (attrs) => ({ "data-summary": String(attrs.summary ?? "") }),
        },
        open: {
          default: true,
          parseHTML: (el) =>
            el.hasAttribute("data-open") ? el.getAttribute("data-open") !== "false" : el.hasAttribute("open"),
          renderHTML: (attrs) => ({ "data-open": attrs.open === false ? "false" : "true" }),
        },
      };
    },

    parseHTML() {
      return [{ tag: 'div[data-type="toggle-block"]' }, { tag: "details" }];
    },

    renderHTML({ HTMLAttributes }) {
      return ["div", mergeAttributes({ "data-type": "toggle-block" }, HTMLAttributes), 0];
    },

    addCommands() {
      return {
        setToggleBlock:
          (summary = "") =>
          ({ commands }) =>
            commands.wrapIn(this.name, { summary, open: true }),
        toggleToggleBlock:
          (summary = "") =>
          ({ commands, editor }) =>
            editor.isActive(this.name)
              ? commands.lift(this.name)
              : commands.wrapIn(this.name, { summary, open: true }),
      };
    },

    addInputRules() {
      return [
        wrappingInputRule({
          find: TOGGLE_INPUT_RULE,
          type: this.type,
          getAttributes: () => ({ summary: "", open: true }),
        }),
      ];
    },

    addKeyboardShortcuts() {
      return {
        Backspace: () => {
          const { empty, $anchor } = this.editor.state.selection;
          if (!empty || !this.editor.isActive(this.name)) return false;
          if ($anchor.parentOffset === 0 && $anchor.index($anchor.depth - 1) === 0) {
            return this.editor.commands.lift(this.name);
          }
          return false;
        },
        Enter: () => {
          const { state, view } = this.editor;
          const { empty, $from } = state.selection;
          if (!empty || $from.depth < 2) return false;
          const parent = $from.parent;
          const container = $from.node($from.depth - 1);
          if (container.type.name !== this.name || parent.type.name !== "paragraph") return false;
          if (parent.content.size > 0 || container.childCount < 2) return false;
          if ($from.index($from.depth - 1) !== container.childCount - 1) return false;
          const paragraph = state.schema.nodes.paragraph;
          if (!paragraph) return false;
          const afterToggle = $from.after($from.depth - 1);
          const tr = state.tr
            .delete($from.before($from.depth), $from.after($from.depth))
            .insert(afterToggle - parent.nodeSize, paragraph.create());
          const target = Math.min(afterToggle - parent.nodeSize + 1, tr.doc.content.size);
          view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(target))).scrollIntoView());
          return true;
        },
      };
    },

    markdownTokenizer: {
      name: "toggleBlock",
      level: "block",
      start(src: string) {
        return src.match(DETAILS_START)?.index ?? -1;
      },
      tokenize(src, _tokens, lexer) {
        const match = DETAILS_BLOCK.exec(src);
        if (!match) return undefined;
        const open = Boolean(match[1]);
        const summary = (match[2] ?? "").trim();
        const body = (match[3] ?? "").trim();
        const tokens = body ? lexer.blockTokens(body) : [];
        return { type: "toggleBlock", raw: match[0], open, summary, tokens } as MarkdownToken;
      },
    },

    parseMarkdown(token, helpers) {
      const typed = token as MarkdownToken & { open?: boolean; summary?: string };
      const children = helpers.parseChildren(token.tokens ?? []);
      return helpers.createNode(
        "toggleBlock",
        { summary: typed.summary ?? "", open: typed.open ?? false },
        children.length ? children : [helpers.createNode("paragraph")],
      );
    },

    renderMarkdown(node: JSONContent, helpers) {
      const open = node.attrs?.open !== false;
      const summary = String(node.attrs?.summary ?? "").trim();
      const body = helpers.renderChildren(node.content ?? [], "\n\n").trim();
      return `<details${open ? " open" : ""}>\n<summary>${summary}</summary>\n\n${body}\n</details>`;
    },

    ...(interactive && nodeView ? { addNodeView: () => VueNodeViewRenderer(nodeView) } : {}),
  });
}
