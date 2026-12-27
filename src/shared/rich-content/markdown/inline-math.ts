const PURE_NUMBER_OR_CURRENCY = /^\d[\d,.\s]*(?:[KkMmBbTt%]|[a-zA-Z]{0,2})?[-–—~～]?$/u;
const LATEX_TEXT_COMMAND =
  /\\(?:text|mathrm|mathbf|mathit|mathsf|mathtt|textbf|textit|operatorname)\{[^}]*\}/gu;
const CJK_CHARACTER = /[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/u;
const MARKDOWN_EMPHASIS_TOKEN = /\*\*|__/u;
const DOLLAR = 0x24;
const BACKSLASH = 0x5c;

function isAsciiDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

function isLineBreak(code: number): boolean {
  return code === 0x0a || code === 0x0d;
}

function isEscapedAt(src: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && src.charCodeAt(i) === BACKSLASH; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function isValidOpeningDollar(src: string, pos: number, maxPos: number): boolean {
  if (pos >= maxPos || src.charCodeAt(pos) !== DOLLAR) return false;
  if (isEscapedAt(src, pos)) return false;
  const next = pos + 1;
  return next < maxPos && src.charCodeAt(next) !== DOLLAR && !/\s/u.test(src[next]!);
}

function isValidClosingDollar(src: string, pos: number, maxPos: number): boolean {
  if (src.charCodeAt(pos) !== DOLLAR || isEscapedAt(src, pos)) return false;
  const next = pos + 1;
  if (next >= maxPos) return true;
  const nextCode = src.charCodeAt(next);
  return nextCode !== DOLLAR && !isAsciiDigit(nextCode);
}

function findClosingDollar(src: string, start: number, maxPos: number): number {
  for (let i = start; i < maxPos; i += 1) {
    if (isLineBreak(src.charCodeAt(i))) return -1;
    if (isValidClosingDollar(src, i, maxPos)) return i;
  }
  return -1;
}

/**
 * Validates whether the interior of a `$...$` span is genuinely LaTeX math rather than prose
 * trapped between two currency amounts (e.g. `$13,500 ... $43,900`).
 */
export function isLikelyInlineLatex(candidate: string): boolean {
  if (!candidate || /^\s|\s$/u.test(candidate)) return false;
  if (PURE_NUMBER_OR_CURRENCY.test(candidate)) return false;
  if (MARKDOWN_EMPHASIS_TOKEN.test(candidate)) return false;
  return !CJK_CHARACTER.test(candidate.replace(LATEX_TEXT_COMMAND, ""));
}

export interface InlineMathMatch {
  readonly start: number;
  readonly end: number;
  readonly raw: string;
  readonly latex: string;
}

/**
 * Parses a single-dollar inline math span starting at `openPos` using Pandoc `tex_math_dollars`
 * rules: skips escaped `\$`, rejects closing `$` followed by digits, and filters currency prose.
 */
export function matchInlineMathAt(
  src: string,
  openPos: number,
  maxPos: number = src.length,
): InlineMathMatch | null {
  if (!isValidOpeningDollar(src, openPos, maxPos)) return null;
  const closePos = findClosingDollar(src, openPos + 1, maxPos);
  if (closePos === -1) return null;
  const latex = src.slice(openPos + 1, closePos);
  if (!isLikelyInlineLatex(latex)) return null;
  return {
    start: openPos,
    end: closePos + 1,
    raw: src.slice(openPos, closePos + 1),
    latex,
  };
}

/** Finds the earliest valid inline `$...$` start offset in `src` (for marked/Tiptap tokenizers). */
export function findNextInlineMathStart(src: string): number {
  let cursor = src.indexOf("$");
  while (cursor !== -1) {
    if (matchInlineMathAt(src, cursor)) return cursor;
    cursor = src.indexOf("$", cursor + 1);
  }
  return -1;
}

/** Finds a valid inline `$...$` span ending exactly at the end of `text` (for live input rules). */
export function matchTrailingInlineMath(text: string): InlineMathMatch | null {
  const closePos = text.length - 1;
  if (closePos <= 0 || text.endsWith("$$") || !isValidClosingDollar(text, closePos, text.length)) {
    return null;
  }
  for (let openPos = closePos - 1; openPos >= 0; openPos -= 1) {
    if (isLineBreak(text.charCodeAt(openPos))) return null;
    if (text.charCodeAt(openPos) !== DOLLAR) continue;
    const matched = matchInlineMathAt(text, openPos, text.length);
    if (matched?.end === text.length) return matched;
  }
  return null;
}
