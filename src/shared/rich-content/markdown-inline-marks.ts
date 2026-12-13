import type { MarkdownIt, StateInline } from "markdown-it";

const SAFE_COLOR_VALUE = /^(?:#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla|oklab|oklch)\([^;{}<>]+\)|var\(--color-[a-z0-9-]+\)|[a-z]{3,20})$/i;
const SIMPLE_TAG_OPEN = /^<(u|sub|sup)>/i;
const MARK_OPEN = /^<mark(?:\s+[^>]*?)?>/i;
const SPAN_COLOR_OPEN = /^<span\s+style=["']\s*color\s*:\s*([^;"'<>]+?)\s*;?\s*["']\s*>/i;
const DATA_COLOR_ATTR = /\bdata-color=["']([^"']+)["']/i;
const STYLE_BG_ATTR = /\bstyle=["'][^"']*background-color\s*:\s*([^;"']+)[^"']*["']/i;

function sanitizeColor(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || !SAFE_COLOR_VALUE.test(trimmed)) return null;
  return trimmed;
}

function findClosingTag(src: string, from: number, tag: string): number {
  return src.toLowerCase().indexOf(`</${tag}>`, from);
}

function pushInlineTag(
  state: StateInline,
  tag: string,
  inner: string,
  attrs?: ReadonlyArray<readonly [string, string]>,
): void {
  const open = state.push(`ext_${tag}_open`, tag, 1);
  if (attrs) {
    for (const [key, value] of attrs) open.attrSet(key, value);
  }
  const tokens: StateInline["tokens"] = [];
  state.md.inline.tokenize(new state.md.inline.State(inner, state.md, state.env, tokens));
  for (const child of tokens) state.tokens.push(child);
  state.push(`ext_${tag}_close`, tag, -1);
}

function parseEqualsHighlight(state: StateInline, silent: boolean): boolean {
  const { src, pos, posMax } = state;
  if (pos + 4 > posMax || src.charCodeAt(pos) !== 0x3d || src.charCodeAt(pos + 1) !== 0x3d) return false;
  const end = src.indexOf("==", pos + 2);
  if (end === -1 || end === pos + 2 || end + 2 > posMax) return false;
  const inner = src.slice(pos + 2, end);
  if (inner.includes("\n") || /^\s|\s$/u.test(inner)) return false;
  if (!silent) pushInlineTag(state, "mark", inner);
  state.pos = end + 2;
  return true;
}

function parseMarkHtmlTag(state: StateInline, silent: boolean): boolean {
  const slice = state.src.slice(state.pos);
  const openMatch = MARK_OPEN.exec(slice);
  if (!openMatch) return false;
  const contentStart = state.pos + openMatch[0].length;
  const closePos = findClosingTag(state.src, contentStart, "mark");
  if (closePos === -1) return false;
  if (!silent) {
    const color =
      sanitizeColor(DATA_COLOR_ATTR.exec(openMatch[0])?.[1]) ??
      sanitizeColor(STYLE_BG_ATTR.exec(openMatch[0])?.[1]);
    const attrs: Array<readonly [string, string]> = [];
    if (color) {
      attrs.push(["data-color", color]);
      attrs.push(["style", `background-color:${color}`]);
    }
    pushInlineTag(state, "mark", state.src.slice(contentStart, closePos), attrs);
  }
  state.pos = closePos + "</mark>".length;
  return true;
}

function parseSimpleHtmlTag(state: StateInline, silent: boolean): boolean {
  const slice = state.src.slice(state.pos);
  const openMatch = SIMPLE_TAG_OPEN.exec(slice);
  if (!openMatch) return false;
  const tag = openMatch[1]!.toLowerCase();
  const contentStart = state.pos + openMatch[0].length;
  const closePos = findClosingTag(state.src, contentStart, tag);
  if (closePos === -1) return false;
  if (!silent) pushInlineTag(state, tag, state.src.slice(contentStart, closePos));
  state.pos = closePos + tag.length + 3;
  return true;
}

function parseSpanColorTag(state: StateInline, silent: boolean): boolean {
  const slice = state.src.slice(state.pos);
  const openMatch = SPAN_COLOR_OPEN.exec(slice);
  if (!openMatch) return false;
  const color = sanitizeColor(openMatch[1]);
  if (!color) return false;
  const contentStart = state.pos + openMatch[0].length;
  const closePos = findClosingTag(state.src, contentStart, "span");
  if (closePos === -1) return false;
  if (!silent) {
    pushInlineTag(state, "span", state.src.slice(contentStart, closePos), [["style", `color:${color}`]]);
  }
  state.pos = closePos + "</span>".length;
  return true;
}

function parseExtendedInlineHtml(state: StateInline, silent: boolean): boolean {
  if (state.src.charCodeAt(state.pos) !== 0x3c) return false;
  return (
    parseMarkHtmlTag(state, silent) ||
    parseSimpleHtmlTag(state, silent) ||
    parseSpanColorTag(state, silent)
  );
}

/** Registers allowlisted inline marks (`==highlight==`, `<mark>`, `<u>`, `<sub>`, `<sup>`, `<span style="color:...">`) safely with `html: false`. */
export function registerExtendedInlineMarks(md: MarkdownIt): void {
  md.inline.ruler.before("emphasis", "extended_highlight", parseEqualsHighlight);
  md.inline.ruler.before("html_inline", "extended_inline_html", parseExtendedInlineHtml);
}
