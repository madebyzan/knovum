import type { MarkdownIt as MarkdownItInstance } from "markdown-it";

const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const UNICODE_PUNCT_RE = /[\p{P}\p{S}]/u;

function codePointBefore(src: string, index: number): number {
  if (index <= 0) return 0x20;
  const code = src.charCodeAt(index - 1);
  if (code >= 0xdc00 && code <= 0xdfff && index >= 2) {
    const high = src.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) {
      return ((high - 0xd800) << 10) + (code - 0xdc00) + 0x10000;
    }
  }
  return code;
}

function codePointAtPos(src: string, index: number, max: number): number {
  if (index >= max) return 0x20;
  return src.codePointAt(index) ?? 0x20;
}

function isCjkCodePoint(codePoint: number): boolean {
  return CJK_CHAR_RE.test(String.fromCodePoint(codePoint));
}

function isPunctCodePoint(codePoint: number): boolean {
  return UNICODE_PUNCT_RE.test(String.fromCodePoint(codePoint));
}

/**
 * Relaxes CommonMark's ASCII-centric flanking rule for `*` emphasis delimiters when CJK text
 * touches fullwidth/Unicode punctuation (e.g. `**摘要把多个问题压成一长句。**现场问答` or
 * `中文**「重点」**内容`), without touching code spans, fences, or `_` snake_case identifiers.
 */
export function registerCjkFriendlyEmphasis(md: MarkdownItInstance): void {
  const BaseState = md.inline.State;
  class CjkFriendlyStateInline extends BaseState {
    override scanDelims(start: number, canSplitWord: boolean) {
      const scanned = super.scanDelims(start, canSplitWord);
      if (this.src.charCodeAt(start) !== 0x2a) return scanned;
      const lastCode = codePointBefore(this.src, start);
      const nextCode = codePointAtPos(this.src, start + scanned.length, this.posMax);
      const canOpen = scanned.can_open || (isCjkCodePoint(lastCode) && isPunctCodePoint(nextCode));
      const canClose = scanned.can_close || (isPunctCodePoint(lastCode) && isCjkCodePoint(nextCode));
      if (canOpen === scanned.can_open && canClose === scanned.can_close) return scanned;
      return { can_open: canOpen, can_close: canClose, length: scanned.length };
    }
  }
  md.inline.State = CjkFriendlyStateInline;
}
