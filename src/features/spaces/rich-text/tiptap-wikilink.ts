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
const KNOVUM_NODE_LINK_TOKEN_RE = /^\[([^[\]\r\n]+?)\]\(knovum-node:\/\/([^\s)]+)\)/i;

function findNextWikiLinkStart(src: string): number {
  const wikiIndex = src.indexOf("[[");
  let nodeLinkIndex = -1;
  let cursor = 0;
  while (cursor < src.length) {
    const schemeIndex = src.toLowerCase().indexOf("](knovum-node://", cursor);
    if (schemeIndex === -1) break;
    const openIndex = src.lastIndexOf("[", schemeIndex);
    if (openIndex >= 0 && (openIndex === 0 || src.charAt(openIndex - 1) !== "!")) {
      const label = src.slice(openIndex + 1, schemeIndex);
      if (label.length > 0 && !/[\r\n[\]]/.test(label)) {
        nodeLinkIndex = openIndex;
        break;
      }
    }
    cursor = schemeIndex + 2;
  }
  if (wikiIndex === -1) return nodeLinkIndex;
  if (nodeLinkIndex === -1) return wikiIndex;
  return Math.min(wikiIndex, nodeLinkIndex);
}

function tokenizeWikiLink(src: string): MarkdownToken | undefined {
  const match = WIKILINK_TOKEN_RE.exec(src);
  if (!match) return undefined;
  const targetTitle = (match[1] ?? "").trim();
  if (!targetTitle) return undefined;
  return {
    type: "wikiLink",
    raw: match[0],
    targetNodeId: null,
    targetTitle,
    alias: normalizeOptionalString(match[2]),
  } as MarkdownToken;
}

function tokenizeKnovumNodeLink(src: string, resolvers?: WikiLinkSchemaResolvers): MarkdownToken | undefined {
  const match = KNOVUM_NODE_LINK_TOKEN_RE.exec(src);
  if (!match) return undefined;
  const targetNodeId = normalizeOptionalString(match[2]);
  if (!targetNodeId) return undefined;
  const label = (match[1] ?? "").trim();
  const liveTitle = normalizeOptionalString(resolvers?.resolveLiveTitle?.(targetNodeId));
  const targetTitle = liveTitle ?? label;
  if (!targetTitle) return undefined;
  return {
    type: "wikiLink",
    raw: match[0],
    targetNodeId,
    targetTitle,
    alias: label && label !== targetTitle ? label : null,
  } as MarkdownToken;
}

function cleanTargetSegment(raw: string): string {
  return raw.replaceAll(/[[\]|\r\n]/g, "").trim();
}

function cleanNodeLinkLabel(raw: string): string {
  return raw.replaceAll(/[[\]\r\n]/g, "").trim();
}

function hasWikiLinkDelimiters(raw: string): boolean {
  return /[[\]|\r\n]/.test(raw);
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

function formatNodeLinkFallback(input: {
  targetNodeId: string;
  rawTarget: string;
  target: string;
  alias: string | null;
  resolveTitleToNodeId?: ((title: string) => string | null) | undefined;
}): string | null {
  const delimited =
    hasWikiLinkDelimiters(input.rawTarget) || (input.alias !== null && hasWikiLinkDelimiters(input.alias));
  const ambiguous =
    input.resolveTitleToNodeId !== undefined &&
    (!input.target || input.resolveTitleToNodeId(input.target) !== input.targetNodeId);
  if (!delimited && !ambiguous) return null;
  const label = cleanNodeLinkLabel(input.alias ?? input.rawTarget) || input.targetNodeId;
  return `[${label}](knovum-node://${input.targetNodeId})`;
}

export function serializeWikiLinkMarkdown(
  attrs: Partial<WikiLinkAttrs>,
  liveTitle?: string | null,
  resolveTitleToNodeId?: ((title: string) => string | null) | undefined,
): string {
  const rawTarget = normalizeOptionalString(liveTitle) ?? normalizeOptionalString(attrs.targetTitle) ?? "";
  const alias = normalizeOptionalString(attrs.alias);
  const targetNodeId = normalizeOptionalString(attrs.targetNodeId);
  const target = cleanTargetSegment(rawTarget);
  if (targetNodeId) {
    const fallback = formatNodeLinkFallback({ targetNodeId, rawTarget, target, alias, resolveTitleToNodeId });
    if (fallback) return fallback;
  }
  if (!target) return "";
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
        return findNextWikiLinkStart(src);
      },
      tokenize(src: string) {
        return tokenizeWikiLink(src) ?? tokenizeKnovumNodeLink(src, resolvers);
      },
    },

    parseMarkdown(token, helpers) {
      const parsed = token as MarkdownToken & {
        targetNodeId?: unknown;
        targetTitle?: unknown;
        alias?: unknown;
      };
      const explicitNodeId = normalizeOptionalString(parsed.targetNodeId);
      const targetTitle = normalizeOptionalString(parsed.targetTitle) ?? "";
      const alias = normalizeOptionalString(parsed.alias);
      const targetNodeId =
        explicitNodeId ?? (targetTitle ? (resolvers?.resolveTitleToNodeId?.(targetTitle) ?? null) : null);
      return helpers.createNode("wikiLink", { targetNodeId, targetTitle, alias });
    },

    renderMarkdown(node: JSONContent) {
      const attrs = (node.attrs ?? {}) as Partial<WikiLinkAttrs>;
      const liveTitle = attrs.targetNodeId ? resolvers?.resolveLiveTitle?.(attrs.targetNodeId) : null;
      return serializeWikiLinkMarkdown(attrs, liveTitle, resolvers?.resolveTitleToNodeId);
    },

    ...(interactive && nodeView ? { addNodeView: () => VueNodeViewRenderer(nodeView) } : {}),
  });
}
