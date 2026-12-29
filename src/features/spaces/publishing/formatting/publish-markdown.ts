export const DIAGRAM_CODE_LANGS = new Set(["mermaid", "plantuml", "graphviz", "dot"]);
export const CODE_SEGMENT_RE = /(```[\s\S]*?```|`[^`\n]+`)/gu;
export const FENCED_CODE_RE = /```([^\r\n`]*)\r?\n([\s\S]*?)```/gu;
export const FENCED_CODE_SINGLE_RE = /^```([^\r\n`]*)\r?\n([\s\S]*?)```$/u;
export const HORIZONTAL_RULE_RE = /^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gmu;
export const CALLOUT_HEADER_RE = /^>[ \t]*\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\r?\n)?/gimu;

const DIRECTIVE_LINE_RE = /^:::(?:gallery|split)[^\r\n]*(?:\r?\n)?|^:::[ \t]*(?:\r?\n)?/gmu;
const TABLE_CELL_COMMENT_RE = /(\|[ \t]*)<!--[\s\S]*?-->[ \t]*/gu;
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/gu;
const SUMMARY_TAG_RE = /<summary\b[^>]*>([\s\S]*?)<\/summary>/giu;
const DETAILS_TAG_RE = /<\/?details\b[^>]*>/giu;
const CITATION_RUN_RE = /[ \t]*(?:\[C\d+(?:\s*,\s*C?\d+)*\])+[ \t]*/gu;
const WIKILINK_ALIAS_RE = /\[\[([^[\]|]+)\|([^[\]]+)\]\]/gu;
const WIKILINK_PLAIN_RE = /\[\[([^[\]|]+)\]\]/gu;
const PUNCTUATION_OR_END_RE = /^(?:$|\r?\n|[.,;:!?。，；：！？、）」】》—–\-)\]}])/u;
const LATIN_WORD_RE = /[A-Za-z0-9]/u;

function stripCitationsFromProse(text: string): string {
  return text.replace(CITATION_RUN_RE, (match: string, offset: number, source: string) => {
    const prev = offset > 0 ? source[offset - 1]! : "";
    const next = source.slice(offset + match.length);
    if (PUNCTUATION_OR_END_RE.test(next) || /^[\r\n]?$/u.test(prev)) return "";
    if (LATIN_WORD_RE.test(prev) && LATIN_WORD_RE.test(next[0] ?? "")) return " ";
    return /^[ \t]/u.test(match) && /[ \t]$/u.test(match) ? " " : "";
  });
}

function sanitizeProseSegment(segment: string): string {
  return stripCitationsFromProse(
    segment
      .replace(DIRECTIVE_LINE_RE, "")
      .replace(TABLE_CELL_COMMENT_RE, "$1")
      .replace(HTML_COMMENT_RE, "")
      .replace(SUMMARY_TAG_RE, "\n$1\n")
      .replace(DETAILS_TAG_RE, "")
      .replace(WIKILINK_ALIAS_RE, "$2")
      .replace(WIKILINK_PLAIN_RE, "$1"),
  );
}

/**
 * Strips Knovum-internal document syntax (AI `[C1]` citation tokens, Tiptap `<!-- bg:... -->`
 * table cell metadata comments, `<details>/<summary>` toggles, `[[Target|Alias]]` wikilinks, and
 * `:::gallery` / `:::split` container markers) while preserving fenced and inline code verbatim.
 */
export function sanitizeKnovumMarkdownForPublish(markdown: string): string {
  if (!markdown) return "";
  return markdown
    .replaceAll("\r\n", "\n")
    .split(CODE_SEGMENT_RE)
    .map((segment) => (segment.startsWith("`") ? segment : sanitizeProseSegment(segment)))
    .join("")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}
