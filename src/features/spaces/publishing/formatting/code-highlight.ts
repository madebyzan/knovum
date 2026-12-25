import type { RichArticleTheme } from "./themes";

// GitHub Light Default palette tuned for WCAG AA (>= 4.5:1) on #F6F7F9 paper surface
const TOKEN_COLORS = {
  comment: "#57606A",
  string: "#0A3069",
  number: "#0969DA",
  keyword: "#CF222E",
  type: "#116329",
  func: "#8250DF",
} as const;

const KEYWORDS = new Set([
  "abstract",
  "as",
  "async",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "crate",
  "def",
  "default",
  "defer",
  "do",
  "elif",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "fn",
  "for",
  "from",
  "func",
  "function",
  "go",
  "if",
  "impl",
  "import",
  "in",
  "interface",
  "let",
  "loop",
  "match",
  "mod",
  "mut",
  "new",
  "nil",
  "None",
  "null",
  "of",
  "package",
  "pass",
  "pub",
  "raise",
  "readonly",
  "ref",
  "return",
  "select",
  "self",
  "Self",
  "static",
  "struct",
  "super",
  "switch",
  "this",
  "throw",
  "trait",
  "true",
  "True",
  "False",
  "try",
  "type",
  "typeof",
  "undefined",
  "use",
  "var",
  "void",
  "where",
  "while",
  "with",
  "yield",
]);

const TOKEN_PATTERN =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|(`(?:\\[\s\S]|[^`])*`|"(?:\\.|[^"\n])*"|'(?:\\.|[^'\n])*')|\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b(?=\s*\()|\b([A-Z][A-Za-z0-9_]*)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b/gu;

function escapeCodeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function span(color: string, text: string, italic = false): string {
  const style = italic ? `color:${color};font-style:italic;` : `color:${color};`;
  return `<span style="${style}">${escapeCodeHtml(text)}</span>`;
}

export function highlightCodeInline(code: string): string {
  let result = "";
  let lastIndex = 0;

  for (const match of code.matchAll(TOKEN_PATTERN)) {
    const start = match.index ?? 0;
    if (start > lastIndex) result += escapeCodeHtml(code.slice(lastIndex, start));

    const [full, comment, str, num, fnName, typeName, ident] = match;
    if (comment) {
      result += span(TOKEN_COLORS.comment, comment, true);
    } else if (str) {
      result += span(TOKEN_COLORS.string, str);
    } else if (num) {
      result += span(TOKEN_COLORS.number, num);
    } else if (fnName) {
      result += KEYWORDS.has(fnName)
        ? span(TOKEN_COLORS.keyword, fnName)
        : span(TOKEN_COLORS.func, fnName);
    } else if (typeName) {
      result += KEYWORDS.has(typeName)
        ? span(TOKEN_COLORS.keyword, typeName)
        : span(TOKEN_COLORS.type, typeName);
    } else if (ident) {
      result += KEYWORDS.has(ident) ? span(TOKEN_COLORS.keyword, ident) : escapeCodeHtml(ident);
    } else {
      result += escapeCodeHtml(full);
    }

    lastIndex = start + full.length;
  }

  if (lastIndex < code.length) result += escapeCodeHtml(code.slice(lastIndex));
  return result;
}

export function renderCodeWindowHtml(
  code: string,
  lang: string,
  theme: RichArticleTheme,
): string {
  const trimmed = code.replace(/\n$/u, "");
  const cleanLang = (lang.trim().split(/\s+/u)[0] ?? "").toLowerCase();
  const langHeader = cleanLang
    ? `<p style="${theme.codeLangStyle}">${escapeCodeHtml(cleanLang)}</p>`
    : "";
  const highlighted = highlightCodeInline(trimmed);
  return (
    `<section style="${theme.codeWindowStyle}">` +
    langHeader +
    `<pre style="${theme.codePreStyle}"><code style="font-family:inherit;background-color:transparent;color:inherit;padding:0;border:0;">${highlighted}</code></pre>` +
    `</section>`
  );
}
