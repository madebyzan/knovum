import { InputRule, mergeAttributes, Node, type JSONContent, type MarkdownToken } from "@tiptap/core";
import { VueNodeViewRenderer } from "@tiptap/vue-3";
import type { Component } from "vue";

export interface WikiLinkAttrs {
  readonly targetNodeId: string | null;
  readonly targetTitle: string;
  readonly alias: string | null;
}

export interface WikiLinkSchemaResolvers {
  readonly resolveLiveTitle?: ((nodeId: string) => string | null) | undefined;
  readonly resolveTitleToNodeId?: ((title: string) => string | null) | undefined;
}

const WIKILINK_TOKEN_RE = /^\[\[([^[\]|\r\n]+?)(?:\|([^[\]|\r\n]+?))?\]\]/;
const WIKILINK_INPUT_RE = /\[\[([^[\]|\r\n]+?)(?:\|([^[\]|\r\n]+?))?\]\]$/;

function cleanTargetSegment(raw: string): string {
  return raw.replaceAll(/[[\]|\r\n]/g, "").trim();
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function formatWikiLinkDisplay(attrs: Partial<WikiLinkAttrs>, liveTitle?: string | null): string {
  const alias = normalizeOptionalString(attrs.alias);
  if (alias) return alias;
  const resolved = normalizeOptionalString(liveTitle);
  if (resolved) return resolved;
  return normalizeOptionalString(attrs.targetTitle) ?? "";
}

export function serializeWikiLinkMarkdown(attrs: Partial<WikiLinkAttrs>, liveTitle?: string | null): string {
  const rawTarget = normalizeOptionalString(liveTitle) ?? normalizeOptionalString(attrs.targetTitle) ?? "";
  const target = cleanTargetSegment(rawTarget);
  if (!target) return "";
  const alias = normalizeOptionalString(attrs.alias);
  const cleanAlias = alias ? cleanTargetSegment(alias) : "";
  return cleanAlias && cleanAlias !== target ? `[[${target}|${cleanAlias}]]` : `[[${target}]]`;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    wikiLink: {
      insertWikiLink: (attrs: WikiLinkAttrs) => ReturnType;
    };
  }
}

export function createWikiLinkExtension(
  interactive: boolean,
  nodeView?: Component,
  resolvers?: WikiLinkSchemaResolvers,
) {
  return Node.create({
    name: "wikiLink",
    group: "inline",
    inline: true,
    atom: true,
    selectable: true,

    addAttributes() {
      return {
        targetNodeId: {
          default: null,
          parseHTML: (element) => normalizeOptionalString(element.getAttribute("data-target-node-id")),
          renderHTML: (attributes) =>
            attributes.targetNodeId ? { "data-target-node-id": String(attributes.targetNodeId) } : {},
        },
        targetTitle: {
          default: "",
          parseHTML: (element) =>
            normalizeOptionalString(element.getAttribute("data-target-title")) ??
            normalizeOptionalString(element.textContent) ??
            "",
          renderHTML: (attributes) => ({ "data-target-title": String(attributes.targetTitle ?? "") }),
        },
        alias: {
          default: null,
          parseHTML: (element) => normalizeOptionalString(element.getAttribute("data-alias")),
          renderHTML: (attributes) => (attributes.alias ? { "data-alias": String(attributes.alias) } : {}),
        },
      };
    },

    parseHTML() {
      return [{ tag: 'span[data-type="wiki-link"]' }];
    },

    renderHTML({ node, HTMLAttributes }) {
      const attrs = node.attrs as Partial<WikiLinkAttrs>;
      const liveTitle = attrs.targetNodeId ? resolvers?.resolveLiveTitle?.(attrs.targetNodeId) : null;
      const label = formatWikiLinkDisplay(attrs, liveTitle);
      return [
        "span",
        mergeAttributes(
          {
            "data-type": "wiki-link",
            class: "ui-wikilink",
            ...(interactive ? {} : { role: "link", tabindex: "0" }),
          },
          HTMLAttributes,
        ),
        label,
      ];
    },

    renderText({ node }) {
      const attrs = node.attrs as Partial<WikiLinkAttrs>;
      const liveTitle = attrs.targetNodeId ? resolvers?.resolveLiveTitle?.(attrs.targetNodeId) : null;
      return formatWikiLinkDisplay(attrs, liveTitle);
    },

    addCommands() {
      return {
        insertWikiLink:
          (attrs: WikiLinkAttrs) =>
          ({ commands }) =>
            commands.insertContent({
              type: this.name,
              attrs: {
                targetNodeId: normalizeOptionalString(attrs.targetNodeId),
                targetTitle: attrs.targetTitle.trim(),
                alias: normalizeOptionalString(attrs.alias),
              },
            }),
      };
    },

    addInputRules() {
      return [
        new InputRule({
          find: WIKILINK_INPUT_RE,
          handler: ({ state, range, match }) => {
            if (state.selection.$from.parent.type.spec.code) return null;
            if (state.selection.$from.marks().some((mark) => mark.type.name === "code")) return null;
            const targetTitle = (match[1] ?? "").trim();
            if (!targetTitle) return null;
            const alias = normalizeOptionalString(match[2]);
            const targetNodeId = resolvers?.resolveTitleToNodeId?.(targetTitle) ?? null;
            const node = this.type.create({ targetNodeId, targetTitle, alias });
            state.tr.replaceWith(range.from, range.to, node);
            return undefined;
          },
        }),
      ];
    },

    markdownTokenizer: {
      name: "wikiLink",
      level: "inline",
      start(src: string) {
        return src.indexOf("[[");
      },
      tokenize(src: string) {
        const match = WIKILINK_TOKEN_RE.exec(src);
        if (!match) return undefined;
        const targetTitle = (match[1] ?? "").trim();
        if (!targetTitle) return undefined;
        const alias = normalizeOptionalString(match[2]);
        return {
          type: "wikiLink",
          raw: match[0],
          targetTitle,
          alias,
        } as MarkdownToken;
      },
    },

    parseMarkdown(token, helpers) {
      const parsed = token as MarkdownToken & { targetTitle?: unknown; alias?: unknown };
      const targetTitle = normalizeOptionalString(parsed.targetTitle) ?? "";
      const alias = normalizeOptionalString(parsed.alias);
      const targetNodeId = targetTitle ? (resolvers?.resolveTitleToNodeId?.(targetTitle) ?? null) : null;
      return helpers.createNode("wikiLink", { targetNodeId, targetTitle, alias });
    },

    renderMarkdown(node: JSONContent) {
      const attrs = (node.attrs ?? {}) as Partial<WikiLinkAttrs>;
      const liveTitle = attrs.targetNodeId ? resolvers?.resolveLiveTitle?.(attrs.targetNodeId) : null;
      return serializeWikiLinkMarkdown(attrs, liveTitle);
    },

    ...(interactive && nodeView ? { addNodeView: () => VueNodeViewRenderer(nodeView) } : {}),
  });
}
