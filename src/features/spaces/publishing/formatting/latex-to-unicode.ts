import { matchInlineMathAt } from "../../../../shared/rich-content/markdown/inline-math";
import { CODE_SEGMENT_RE } from "./publish-markdown";

const DISPLAY_MATH_RE = /\$\$([\s\S]+?)\$\$/gu;

const LATEX_SYMBOLS: readonly [RegExp, string][] = [
  [/\\approx\b/gu, "≈"],
  [/\\neq\b|\\ne\b/gu, "≠"],
  [/\\leq\b|\\le\b/gu, "≤"],
  [/\\geq\b|\\ge\b/gu, "≥"],
  [/\\times\b/gu, "×"],
  [/\\div\b/gu, "÷"],
  [/\\pm\b/gu, "±"],
  [/\\mp\b/gu, "∓"],
  [/\\cdot\b/gu, "·"],
  [/\\infty\b/gu, "∞"],
  [/\\leftrightarrow\b/gu, "↔"],
  [/\\Leftrightarrow\b/gu, "⇔"],
  [/\\to\b|\\rightarrow\b/gu, "→"],
  [/\\leftarrow\b/gu, "←"],
  [/\\Rightarrow\b/gu, "⇒"],
  [/\\Delta\b/gu, "Δ"],
  [/\\delta\b/gu, "δ"],
  [/\\alpha\b/gu, "α"],
  [/\\beta\b/gu, "β"],
  [/\\gamma\b/gu, "γ"],
  [/\\Gamma\b/gu, "Γ"],
  [/\\sigma\b/gu, "σ"],
  [/\\Sigma\b|\\sum\b/gu, "∑"],
  [/\\prod\b/gu, "∏"],
  [/\\pi\b/gu, "π"],
  [/\\mu\b/gu, "μ"],
  [/\\lambda\b/gu, "λ"],
  [/\\theta\b/gu, "θ"],
  [/\\omega\b/gu, "ω"],
  [/\\Omega\b/gu, "Ω"],
  [/\\rho\b/gu, "ρ"],
  [/\\varepsilon\b|\\epsilon\b/gu, "ε"],
  [/\\partial\b/gu, "∂"],
  [/\\int\b/gu, "∫"],
  [/\\in\b/gu, "∈"],
  [/\\notin\b/gu, "∉"],
  [/\\subset\b/gu, "⊂"],
  [/\\forall\b/gu, "∀"],
  [/\\exists\b/gu, "∃"],
  [/\\cdots\b|\\ldots\b|\\dots\b/gu, "…"],
  [/\\sim\b/gu, "~"],
  [/\\%/gu, "%"],
  [/\\,/gu, " "],
  [/\\;/gu, " "],
  [/\\quad\b|\\qquad\b/gu, "  "],
  [/\\(?:left|right)\b\.?/gu, ""],
];

const MATH_FUNCTIONS_RE =
  /\\(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|arcsin|arccos|arctan|log|ln|exp|lim|max|min|sup|inf|arg|det|gcd|mod|deg|Pr)\b/gu;

const SUPERSCRIPTS: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "+": "⁺",
  "-": "⁻",
  n: "ⁿ",
};

function readDelimitedGroup(
  src: string,
  start: number,
  open: string,
  close: string,
): { content: string; end: number } | null {
  if (src[start] !== open) return null;
  let depth = 0;
  for (let i = start; i < src.length; i += 1) {
    if (src[i] === open) depth += 1;
    else if (src[i] === close) {
      depth -= 1;
      if (depth === 0) return { content: src.slice(start + 1, i), end: i + 1 };
    }
  }
  return null;
}

function readNextBraceGroup(src: string, start: number): { content: string; end: number } | null {
  let cursor = start;
  while (src[cursor] === " ") cursor += 1;
  return readDelimitedGroup(src, cursor, "{", "}");
}

function formatFractionPair(numRaw: string, denRaw: string, depth: number): string {
  const numText = replaceFractions(numRaw.trim(), depth + 1);
  const denText = replaceFractions(denRaw.trim(), depth + 1);
  const lhs = /[+\-/]/.test(numText) ? `(${numText})` : numText;
  const rhs = /[+\-*/\s]/.test(denText) ? `(${denText})` : denText;
  return `${lhs} / ${rhs}`;
}

function replaceFractions(expr: string, depth = 0): string {
  if (depth >= 6 || !expr.includes("\\frac")) return expr;
  let out = expr;
  let searchFrom = 0;
  let guard = 0;
  while (guard++ < 24) {
    const idx = out.indexOf("\\frac", searchFrom);
    if (idx === -1) break;
    const num = readNextBraceGroup(out, idx + 5);
    const den = num ? readNextBraceGroup(out, num.end) : null;
    if (!num || !den) {
      searchFrom = idx + 5;
      continue;
    }
    const replacement = formatFractionPair(num.content, den.content, depth);
    out = `${out.slice(0, idx)}${replacement}${out.slice(den.end)}`;
    searchFrom = idx + replacement.length;
  }
  return out;
}

function readRootDegree(src: string, start: number): { prefix: string; end: number } {
  if (src[start] !== "[") return { prefix: "√", end: start };
  const degree = readDelimitedGroup(src, start, "[", "]");
  if (!degree) return { prefix: "√", end: start };
  const deg = degree.content.trim();
  const prefix = deg === "3" ? "∛" : deg === "4" ? "∜" : `${deg}√`;
  let cursor = degree.end;
  while (src[cursor] === " ") cursor += 1;
  return { prefix, end: cursor };
}

function replaceSqrt(expr: string, depth = 0): string {
  if (depth >= 6 || !expr.includes("\\sqrt")) return expr;
  let out = expr;
  let searchFrom = 0;
  let guard = 0;
  while (guard++ < 16) {
    const idx = out.indexOf("\\sqrt", searchFrom);
    if (idx === -1) break;
    let cursor = idx + 5;
    while (out[cursor] === " ") cursor += 1;
    const root = readRootDegree(out, cursor);
    const arg = readDelimitedGroup(out, root.end, "{", "}");
    if (!arg) {
      searchFrom = idx + 5;
      continue;
    }
    const inner = replaceSqrt(arg.content.trim(), depth + 1);
    const formatted =
      inner.length <= 2 && !/\s/.test(inner) ? `${root.prefix}${inner}` : `${root.prefix}(${inner})`;
    out = `${out.slice(0, idx)}${formatted}${out.slice(arg.end)}`;
    searchFrom = idx + formatted.length;
  }
  return out;
}

function formatScripts(expr: string): string {
  return expr
    .replace(/\^\{([^{}]+)\}/gu, (_m, inner: string) =>
      [...inner].every((ch) => ch in SUPERSCRIPTS)
        ? [...inner].map((ch) => SUPERSCRIPTS[ch]).join("")
        : `^(${inner})`,
    )
    .replace(/\^([0-9n])/gu, (_m, ch: string) => SUPERSCRIPTS[ch] ?? `^${ch}`)
    .replace(/_\{([^{}]+)\}/gu, "_$1");
}

export function latexExpressionToUnicode(rawExpr: string): string {
  let out = rawExpr.replace(/\s+/gu, " ").trim();
  out = out.replace(/\\(?:text|mathrm|mathbf|textbf|mathit|operatorname|mathsf)\s*\{([^{}]*)\}/gu, "$1");
  out = replaceFractions(out);
  out = replaceSqrt(out);
  out = out.replace(MATH_FUNCTIONS_RE, "$1");
  for (const [pattern, replacement] of LATEX_SYMBOLS) out = out.replace(pattern, replacement);
  return formatScripts(out)
    .replace(/\\([a-zA-Z]+)/gu, "$1")
    .replace(/[{}]/gu, "")
    .replace(/\s{2,}/gu, " ")
    .replace(/([Δ∑∏√∛∜])\s+([A-Za-z\u4E00-\u9FFF])/gu, "$1$2")
    .trim();
}

function replaceInlineMathInSegment(segment: string): string {
  if (!segment.includes("$")) return segment;
  let out = "";
  let cursor = 0;
  while (cursor < segment.length) {
    const dollarIdx = segment.indexOf("$", cursor);
    if (dollarIdx === -1) {
      out += segment.slice(cursor);
      break;
    }
    const matched = matchInlineMathAt(segment, dollarIdx);
    if (!matched) {
      out += segment.slice(cursor, dollarIdx + 1);
      cursor = dollarIdx + 1;
      continue;
    }
    out += segment.slice(cursor, matched.start);
    out += latexExpressionToUnicode(matched.latex);
    cursor = matched.end;
  }
  return out;
}

/** Converts LaTeX display (`$$...$$`) and inline (`$...$`) math to readable Unicode outside code. */
export function convertLatexMathToUnicode(markdown: string): string {
  if (!markdown || !markdown.includes("$")) return markdown;
  return markdown
    .split(CODE_SEGMENT_RE)
    .map((segment) =>
      segment.startsWith("`")
        ? segment
        : replaceInlineMathInSegment(
            segment.replace(DISPLAY_MATH_RE, (_m, expr: string) => latexExpressionToUnicode(expr)),
          ),
    )
    .join("");
}
