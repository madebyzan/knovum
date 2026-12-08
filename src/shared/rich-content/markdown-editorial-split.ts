import type { MarkdownIt, StateBlock, StateCore } from "markdown-it";

import { normalizeSplitAlign, normalizeSplitRatio, normalizeSplitSide } from "./editorial-split";
import { escapeHtml } from "./escape-html";
import { isDirectiveCloseLine, parseDirectiveOpenLine } from "./markdown-directives";

function findDirectiveEndLine(
  state: StateBlock,
  startLine: number,
  endLine: number,
  fenceLength: number,
): number {
  let depth = 1;
  for (let i = startLine + 1; i < endLine; i += 1) {
    const start = state.bMarks[i]! + state.tShift[i]!;
    const line = state.src.slice(start, state.eMarks[i]!);
    if (parseDirectiveOpenLine(line)) depth += 1;
    else if (isDirectiveCloseLine(line, fenceLength)) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseSplitDirective(
  state: StateBlock,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean {
  const startPos = state.bMarks[startLine]! + state.tShift[startLine]!;
  const open = parseDirectiveOpenLine(state.src.slice(startPos, state.eMarks[startLine]!));
  if (!open || open.name !== "split") return false;

  const closeLine = findDirectiveEndLine(state, startLine, endLine, open.fenceLength);
  if (closeLine === -1) return false;
  if (silent) return true;

  const openToken = state.push("editorial_split_open", "div", 1);
  openToken.meta = {
    side: normalizeSplitSide(open.attrs.side),
    ratio: normalizeSplitRatio(open.attrs.ratio),
    align: normalizeSplitAlign(open.attrs.align),
  };
  openToken.map = [startLine, closeLine + 1];

  const oldParent = state.parentType;
  const oldLineMax = state.lineMax;
  state.lineMax = closeLine;
  state.md.block.tokenize(state, startLine + 1, closeLine);
  state.parentType = oldParent;
  state.lineMax = oldLineMax;

  state.push("editorial_split_close", "div", -1);
  state.line = closeLine + 1;
  return true;
}

type InlineChild = NonNullable<StateCore["tokens"][number]["children"]>[number];

function isParagraphTriple(tokens: StateCore["tokens"], index: number): boolean {
  return (
    tokens[index]?.type === "paragraph_open" &&
    tokens[index + 1]?.type === "inline" &&
    tokens[index + 2]?.type === "paragraph_close"
  );
}

function isSignificantInline(child: InlineChild): boolean {
  if (child.type === "softbreak" || child.type === "hardbreak") return false;
  return !(child.type === "text" && !child.content.trim());
}

function extractLeadingImage(
  tokens: StateCore["tokens"],
  openIndex: number,
  closeIndex: number,
): { src: string; alt: string; removeFrom: number; removeCount: number } | null {
  for (let i = openIndex + 1; i < closeIndex - 2; i += 1) {
    if (!isParagraphTriple(tokens, i)) continue;
    const significant = (tokens[i + 1]!.children ?? []).filter(isSignificantInline);
    if (significant.length === 1 && significant[0]!.type === "image") {
      const img = significant[0]!;
      return { src: String(img.attrGet("src") ?? ""), alt: img.content ?? "", removeFrom: i, removeCount: 3 };
    }
  }
  return null;
}

function findSplitCloseIndex(tokens: StateCore["tokens"], openIndex: number): number {
  let depth = 1;
  for (let idx = openIndex + 1; idx < tokens.length; idx += 1) {
    const type = tokens[idx]!.type;
    if (type === "editorial_split_open") depth += 1;
    else if (type === "editorial_split_close") {
      depth -= 1;
      if (depth === 0) return idx;
    }
  }
  return tokens.length;
}

function appendSplitBody(
  tokens: StateCore["tokens"],
  range: { start: number; end: number; skipFrom: number; skipEnd: number },
  output: StateCore["tokens"],
) {
  for (let j = range.start; j < range.end; j += 1) {
    if (j < range.skipFrom || j >= range.skipEnd) output.push(tokens[j]!);
  }
}

function consumeEditorialSplit(state: StateCore, openIndex: number, output: StateCore["tokens"]): number {
  const source = state.tokens;
  const closeIdx = findSplitCloseIndex(source, openIndex);
  const media = extractLeadingImage(source, openIndex, closeIdx);
  const meta = (source[openIndex]!.meta ?? {}) as { side?: string; ratio?: number; align?: string };
  const openTok = new state.Token("editorial_split_head", "div", 1);
  openTok.meta = { ...meta, src: media ? media.src : "", alt: media ? media.alt : "" };
  openTok.map = source[openIndex]!.map;
  output.push(openTok);
  appendSplitBody(
    source,
    {
      start: openIndex + 1,
      end: closeIdx,
      skipFrom: media ? media.removeFrom : -1,
      skipEnd: media ? media.removeFrom + media.removeCount : -1,
    },
    output,
  );
  output.push(new state.Token("editorial_split_tail", "div", -1));
  return closeIdx + 1;
}

function transformEditorialSplits(state: StateCore) {
  const source = state.tokens;
  const output: StateCore["tokens"] = [];
  let i = 0;
  while (i < source.length) {
    if (source[i]!.type === "editorial_split_open") {
      i = consumeEditorialSplit(state, i, output);
    } else {
      output.push(source[i]!);
      i += 1;
    }
  }
  state.tokens = output;
}

export function registerEditorialSplitMarkdownPlugin(md: MarkdownIt): void {
  md.block.ruler.before("fence", "editorial_split_directive", parseSplitDirective, {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });
  md.core.ruler.after("gfm_task_lists", "editorial_splits", transformEditorialSplits);

  md.renderer.rules.editorial_split_head = (tokens, index) => {
    const meta = (tokens[index]?.meta ?? {}) as {
      side?: unknown;
      ratio?: unknown;
      align?: unknown;
      src?: string;
      alt?: string;
    };
    const side = normalizeSplitSide(meta.side);
    const ratio = normalizeSplitRatio(meta.ratio);
    const align = normalizeSplitAlign(meta.align);
    const src = escapeHtml(meta.src ?? "");
    const alt = escapeHtml((meta.alt ?? "").trim());
    const caption = alt ? `<figcaption class="ui-editorial-split-caption">${alt}</figcaption>` : "";
    const mediaHtml = src
      ? `<figure class="ui-editorial-split-media"><div class="ui-editorial-split-frame"><img src="${src}" alt="${alt}" loading="lazy" /></div>${caption}</figure>`
      : "";
    return `<section class="ui-editorial-split" data-type="editorial-split" data-side="${side}" data-align="${align}" style="--split-ratio:${ratio}%">${mediaHtml}<div class="ui-editorial-split-prose">`;
  };

  md.renderer.rules.editorial_split_tail = () => "</div></section>\n";
}
