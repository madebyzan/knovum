import type { JSONContent, MarkdownParseHelpers, MarkdownRendererHelpers, MarkdownToken } from "@tiptap/core";
import { compact } from "es-toolkit";

import { matchDirectiveBlock } from "../../../shared/rich-content/markdown/directives";
import {
  formatSplitDirectiveHeader,
  normalizeSplitAlign,
  normalizeSplitRatio,
  normalizeSplitSide,
} from "../../../shared/rich-content/markdown/editorial-split";

const SPLIT_DIRECTIVE_START = /^:{3,}split(?:\{[^}]*\})?[ \t]*$/im;

interface SplitImageAttrs {
  readonly src: string;
  readonly alt: string;
  readonly assetPath: string | null;
}

function toImageAttrs(node: JSONContent): SplitImageAttrs {
  const attrs = node.attrs ?? {};
  return {
    src: String(attrs.src ?? ""),
    alt: String(attrs.alt ?? ""),
    assetPath: typeof attrs.assetPath === "string" ? attrs.assetPath : null,
  };
}

function extractImageFromNode(node: JSONContent): SplitImageAttrs | null {
  if (node.type === "image") return toImageAttrs(node);
  const first = node.type === "paragraph" && node.content?.length === 1 ? node.content[0] : null;
  return first?.type === "image" ? toImageAttrs(first) : null;
}

function splitLeadingImage(nodes: readonly JSONContent[]) {
  let image: SplitImageAttrs | null = null;
  const prose: JSONContent[] = [];
  for (const node of nodes) {
    const found: SplitImageAttrs | null = image ? null : extractImageFromNode(node);
    if (found) image = found;
    else prose.push(node);
  }
  return { image, prose };
}

function escapeMarkdownAlt(value: string): string {
  return value.replaceAll("]", "\\]").replace(/\r?\n/gu, " ").trim();
}

export const editorialSplitMarkdownSpec = {
  markdownTokenizer: {
    name: "editorialSplit",
    level: "block" as const,
    start: (src: string) => src.match(SPLIT_DIRECTIVE_START)?.index ?? -1,
    tokenize(src: string, _tokens: unknown, lexer: { blockTokens: (body: string) => MarkdownToken[] }) {
      const matched = matchDirectiveBlock(src, "split");
      if (!matched) return undefined;
      return {
        type: "editorialSplit",
        raw: matched.raw,
        side: normalizeSplitSide(matched.attrs.side),
        ratio: normalizeSplitRatio(matched.attrs.ratio),
        align: normalizeSplitAlign(matched.attrs.align),
        tokens: lexer.blockTokens(matched.body),
      } as MarkdownToken;
    },
  },

  parseMarkdown(token: MarkdownToken, helpers: MarkdownParseHelpers) {
    const meta = token as MarkdownToken & { side?: unknown; ratio?: unknown; align?: unknown };
    const { image, prose } = splitLeadingImage(helpers.parseChildren(token.tokens ?? []));
    return helpers.createNode(
      "editorialSplit",
      {
        src: image?.src ?? "",
        assetPath: image?.assetPath ?? null,
        alt: image?.alt ?? "",
        side: normalizeSplitSide(meta.side),
        ratio: normalizeSplitRatio(meta.ratio),
        align: normalizeSplitAlign(meta.align),
      },
      prose.length ? prose : [helpers.createNode("paragraph")],
    );
  },

  renderMarkdown(node: JSONContent, helpers: MarkdownRendererHelpers) {
    const header = formatSplitDirectiveHeader(
      normalizeSplitSide(node.attrs?.side),
      normalizeSplitRatio(node.attrs?.ratio),
      normalizeSplitAlign(node.attrs?.align),
    );
    const src = String(node.attrs?.src ?? "");
    const imgLine = src ? `![${escapeMarkdownAlt(String(node.attrs?.alt ?? ""))}](${src})` : "";
    const prose = helpers.renderChildren(node.content ?? [], "\n\n").trim();
    return `${header}\n${compact([imgLine, prose]).join("\n\n")}\n:::`;
  },
};
