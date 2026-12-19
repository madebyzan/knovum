import { mergeAttributes, Node } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { VueNodeViewRenderer } from "@tiptap/vue-3";
import type { Component } from "vue";

import { toDesktopAssetUrl } from "../../../foundation/desktop/asset-url";
import {
  DEFAULT_SPLIT_RATIO,
  normalizeSplitAlign,
  normalizeSplitRatio,
  normalizeSplitSide,
} from "../../../shared/rich-content/markdown/editorial-split";
import { editorialSplitMarkdownSpec } from "./tiptap-editorial-split-markdown";

function isSplitControlTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest("[data-split-control]"));
}

export function createEditorialSplitExtension(mode: "interactive" | "static", nodeView?: Component) {
  const interactive = mode === "interactive";
  return Node.create({
    name: "editorialSplit",
    group: "block",
    content: "block+",
    defining: true,
    isolating: true,

    addAttributes() {
      return {
        src: { default: "" },
        assetPath: { default: null, rendered: false },
        alt: { default: "" },
        side: {
          default: "left",
          parseHTML: (el) => normalizeSplitSide(el.getAttribute("data-side")),
          renderHTML: (attrs) => ({ "data-side": normalizeSplitSide(attrs.side) }),
        },
        ratio: {
          default: DEFAULT_SPLIT_RATIO,
          parseHTML: (el) => normalizeSplitRatio(el.getAttribute("data-ratio")),
          renderHTML: (attrs) => ({ "data-ratio": String(normalizeSplitRatio(attrs.ratio)) }),
        },
        align: {
          default: "top",
          parseHTML: (el) => normalizeSplitAlign(el.getAttribute("data-align")),
          renderHTML: (attrs) => ({ "data-align": normalizeSplitAlign(attrs.align) }),
        },
      };
    },

    parseHTML() {
      return [{ tag: 'section[data-type="editorial-split"]' }];
    },

    renderHTML({ node, HTMLAttributes }) {
      const side = normalizeSplitSide(node.attrs.side);
      const ratio = normalizeSplitRatio(node.attrs.ratio);
      const align = normalizeSplitAlign(node.attrs.align);
      const src = node.attrs.assetPath
        ? toDesktopAssetUrl(String(node.attrs.assetPath))
        : String(node.attrs.src ?? "");
      const img = ["img", { src, alt: String(node.attrs.alt ?? "") }];
      return [
        "section",
        mergeAttributes(
          {
            "data-type": "editorial-split",
            "data-side": side,
            "data-align": align,
            class: "ui-editorial-split",
            style: `--split-ratio:${ratio}%`,
          },
          HTMLAttributes,
        ),
        [
          "figure",
          { class: "ui-editorial-split-media" },
          ["div", { class: "ui-editorial-split-frame" }, img],
        ],
        ["div", { class: "ui-editorial-split-prose" }, 0],
      ];
    },

    addKeyboardShortcuts() {
      return {
        Enter: () => {
          const { state, view } = this.editor;
          const { empty, $from } = state.selection;
          if (!empty || $from.depth < 2) return false;
          const parent = $from.parent;
          const container = $from.node($from.depth - 1);
          const isTrailingEmpty =
            container.type.name === this.name &&
            parent.type.name === "paragraph" &&
            parent.content.size === 0 &&
            container.childCount >= 2 &&
            $from.index($from.depth - 1) === container.childCount - 1;
          const paragraph = isTrailingEmpty ? state.schema.nodes.paragraph : undefined;
          if (!paragraph) return false;
          const after = $from.after($from.depth - 1);
          const tr = state.tr
            .delete($from.before($from.depth), $from.after($from.depth))
            .insert(after - parent.nodeSize, paragraph.create());
          const target = Math.min(after - parent.nodeSize + 1, tr.doc.content.size);
          view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(target))).scrollIntoView());
          return true;
        },
      };
    },

    ...editorialSplitMarkdownSpec,

    ...(interactive && nodeView
      ? {
          addNodeView: () =>
            VueNodeViewRenderer(nodeView, {
              stopEvent: ({ event }) => isSplitControlTarget(event.target),
            }),
        }
      : {}),
  });
}
