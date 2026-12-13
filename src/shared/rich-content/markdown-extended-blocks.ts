import type { MarkdownIt, StateBlock, StateCore } from "markdown-it";

import { escapeHtml } from "./escape-html";
import { registerExtendedInlineMarks } from "./markdown-inline-marks";
import { normalizeTableCellAlignment, parseTableCellMetaPrefix } from "./table-cell-meta";

const DETAILS_OPEN_LINE =
  /^[ \t]*<details(?:\s+(open))?[ \t]*>(?:[ \t]*<summary>([\s\S]*?)<\/summary>)?[ \t]*$/i;
const SUMMARY_LINE = /^[ \t]*<summary>([\s\S]*?)<\/summary>[ \t]*$/i;
const DETAILS_CLOSE_LINE = /^[ \t]*<\/details>[ \t]*$/i;
const DETAILS_NESTED_OPEN = /^[ \t]*<details(?:\s+open)?[ \t]*>/i;
const TOC_LINE = /^[ \t]*(?:\[\[toc\]\]|\[toc\])[ \t]*$/i;
const STYLE_ALIGN_REGEX = /text-align\s*:\s*(left|center|right)/i;

interface TocHeadingEntry {
  readonly level: number;
  readonly text: string;
  readonly id: string;
}

function getLine(state: StateBlock, lineIndex: number): string {
  const start = state.bMarks[lineIndex]! + state.tShift[lineIndex]!;
  return state.src.slice(start, state.eMarks[lineIndex]!);
}

function findDetailsCloseLine(state: StateBlock, startLine: number, endLine: number): number {
  let depth = 1;
  for (let lineIndex = startLine + 1; lineIndex < endLine; lineIndex += 1) {
    const line = getLine(state, lineIndex);
    if (DETAILS_NESTED_OPEN.test(line)) depth += 1;
    else if (DETAILS_CLOSE_LINE.test(line)) {
      depth -= 1;
      if (depth === 0) return lineIndex;
    }
  }
  return -1;
}

function resolveDetailsSummary(
  state: StateBlock,
  inlineSummary: string,
  firstBodyLine: number,
  closeLine: number,
): { summary: string; bodyStart: number } {
  if (inlineSummary) return { summary: inlineSummary, bodyStart: firstBodyLine };
  let bodyStart = firstBodyLine;
  while (bodyStart < closeLine && !getLine(state, bodyStart).trim()) bodyStart += 1;
  const match = bodyStart < closeLine ? SUMMARY_LINE.exec(getLine(state, bodyStart)) : null;
  if (!match) return { summary: "", bodyStart };
  return { summary: match[1]!.trim(), bodyStart: bodyStart + 1 };
}

function parseDetailsBlock(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  const openMatch = DETAILS_OPEN_LINE.exec(getLine(state, startLine));
  if (!openMatch) return false;
  const closeLine = findDetailsCloseLine(state, startLine, endLine);
  if (closeLine === -1) return false;
  if (silent) return true;

  const { summary, bodyStart } = resolveDetailsSummary(
    state,
    (openMatch[2] ?? "").trim(),
    startLine + 1,
    closeLine,
  );

  const openToken = state.push("toggle_block_open", "details", 1);
  openToken.attrSet("class", "ui-toggle-block");
  openToken.attrSet("data-type", "toggle-block");
  if (openMatch[1]) openToken.attrSet("open", "");
  openToken.map = [startLine, closeLine + 1];

  const summaryOpen = state.push("toggle_summary_open", "summary", 1);
  summaryOpen.attrSet("class", "ui-toggle-summary");
  const summaryInline = state.push("inline", "", 0);
  summaryInline.content = summary;
  summaryInline.children = [];
  state.push("toggle_summary_close", "summary", -1);

  const bodyOpen = state.push("toggle_body_open", "div", 1);
  bodyOpen.attrSet("class", "ui-toggle-body");
  const oldParent = state.parentType;
  const oldLineMax = state.lineMax;
  state.lineMax = closeLine;
  state.md.block.tokenize(state, bodyStart, closeLine);
  state.parentType = oldParent;
  state.lineMax = oldLineMax;
  state.push("toggle_body_close", "div", -1);

  state.push("toggle_block_close", "details", -1);
  state.line = closeLine + 1;
  return true;
}

function parseTocBlock(state: StateBlock, startLine: number, _endLine: number, silent: boolean): boolean {
  if (!TOC_LINE.test(getLine(state, startLine))) return false;
  if (silent) return true;
  const token = state.push("toc_block", "nav", 0);
  token.map = [startLine, startLine + 1];
  state.line = startLine + 1;
  return true;
}

function applyCellMeta(
  cellOpen: StateCore["tokens"][number],
  backgroundColor: string | null,
  textAlign: string | null,
): void {
  if (backgroundColor) cellOpen.attrSet("data-bg-color", backgroundColor);
  if (textAlign) {
    cellOpen.attrSet("data-align", textAlign);
    cellOpen.attrSet("style", `text-align:${textAlign}`);
  }
}

function readStringAttr(token: StateCore["tokens"][number], name: string): string | null {
  const value = token.attrGet(name);
  return value === null ? null : String(value);
}

function stripCellMetaFromChildren(
  children: NonNullable<StateCore["tokens"][number]["children"]>,
  cellOpen: StateCore["tokens"][number],
): void {
  let backgroundColor = readStringAttr(cellOpen, "data-bg-color");
  let textAlign = readStringAttr(cellOpen, "data-align");

  for (const child of children) {
    if (child.type !== "text" && child.type !== "html_inline") break;
    const parsed = parseTableCellMetaPrefix(child.content);
    if (!parsed.backgroundColor && !parsed.textAlign) {
      if (child.content.trim()) break;
      continue;
    }
    backgroundColor = parsed.backgroundColor ?? backgroundColor;
    textAlign = parsed.textAlign ?? textAlign;
    child.content = parsed.text;
    if (parsed.text.trim()) break;
  }

  applyCellMeta(cellOpen, backgroundColor, textAlign);
}

function applyStyleAlignAttribute(token: StateCore["tokens"][number]): void {
  if (readStringAttr(token, "data-align")) return;
  const styleMatch = STYLE_ALIGN_REGEX.exec(readStringAttr(token, "style") ?? "");
  const styleAlign = styleMatch ? normalizeTableCellAlignment(styleMatch[1]) : null;
  if (styleAlign) token.attrSet("data-align", styleAlign);
}

function processTableCellToken(tokens: StateCore["tokens"], index: number): void {
  const token = tokens[index]!;
  if (token.type !== "td_open" && token.type !== "th_open") return;
  applyStyleAlignAttribute(token);
  const next = tokens[index + 1];
  if (next?.type !== "inline" || !next.children?.length) return;
  stripCellMetaFromChildren(next.children, token);
  next.content = parseTableCellMetaPrefix(next.content).text;
}

function transformTableCellMeta(state: StateCore): void {
  for (let i = 0; i < state.tokens.length; i += 1) {
    processTableCellToken(state.tokens, i);
  }
}

function slugifyHeading(text: string, counts: Map<string, number>): string {
  const base =
    text
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .replace(/\s+/gu, "-") || "section";
  const seen = counts.get(base) ?? 0;
  counts.set(base, seen + 1);
  return seen === 0 ? base : `${base}-${seen}`;
}

function readHeadingEntry(
  tokens: StateCore["tokens"],
  openIndex: number,
  slugCounts: Map<string, number>,
): TocHeadingEntry | null {
  const openToken = tokens[openIndex]!;
  const inlineToken = tokens[openIndex + 1];
  if (inlineToken?.type !== "inline") return null;
  const text = inlineToken.content.trim();
  if (!text) return null;
  const level = Number(openToken.tag.slice(1)) || 1;
  const existingId = readStringAttr(openToken, "id");
  const id = existingId || slugifyHeading(text, slugCounts);
  if (!existingId) openToken.attrSet("id", id);
  return { level, text, id };
}

function populateTocBlocks(state: StateCore): void {
  const headings: TocHeadingEntry[] = [];
  const tocTokens: StateCore["tokens"] = [];
  const slugCounts = new Map<string, number>();

  for (let i = 0; i < state.tokens.length; i += 1) {
    const token = state.tokens[i]!;
    if (token.type === "toc_block") tocTokens.push(token);
    else if (token.type === "heading_open") {
      const entry = readHeadingEntry(state.tokens, i, slugCounts);
      if (entry) headings.push(entry);
    }
  }

  for (const tocToken of tocTokens) tocToken.meta = { headings };
}

function renderTocHtml(headings: readonly TocHeadingEntry[]): string {
  if (!headings.length) return "";
  const minLevel = headings.reduce((lowest, entry) => Math.min(lowest, entry.level), 6);
  const items = headings
    .map((entry) => {
      const indentPx = (entry.level - minLevel) * 18;
      return `<li class="ui-toc-item" style="padding-left:${indentPx}px"><a href="#${escapeHtml(entry.id)}" class="ui-toc-link">${escapeHtml(entry.text)}</a></li>`;
    })
    .join("");
  return `<nav class="ui-toc" data-type="table-of-contents"><ol class="ui-toc-list">${items}</ol></nav>\n`;
}

/** Registers extended Markdown blocks & inline marks (table cell tones/align, `<details>` toggles, `[TOC]`, inline marks). */
export function registerExtendedMarkdownBlocks(md: MarkdownIt): void {
  md.block.ruler.before("fence", "extended_details_block", parseDetailsBlock, {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });
  md.block.ruler.before("paragraph", "extended_toc_block", parseTocBlock, {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });
  md.core.ruler.after("inline", "extended_table_cell_meta", transformTableCellMeta);
  md.core.ruler.after("extended_table_cell_meta", "extended_toc_populate", populateTocBlocks);
  registerExtendedInlineMarks(md);

  md.renderer.rules.toc_block = (tokens, index) => {
    const meta = tokens[index]?.meta as { headings?: readonly TocHeadingEntry[] } | undefined;
    return renderTocHtml(meta?.headings ?? []);
  };
}
