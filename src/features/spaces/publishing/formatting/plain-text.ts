import type { PublishSourceCitation } from "../../../../shared/contracts/generated/spaces/PublishSourceCitation";

function normalizeMarkdownTableLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return line;
  if (/^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/u.test(trimmed)) return null;
  if (!/^\|.*\|$/u.test(trimmed)) return line;
  const cells = trimmed
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim())
    .filter(Boolean);
  return cells.length > 0 ? cells.join(" · ") : null;
}

export function markdownToCleanPlainText(
  markdown: string,
  citations: readonly PublishSourceCitation[] = [],
): string {
  const normalizedLines = markdown
    .replace(/```[^\n]*\n([\s\S]*?)```/gu, "$1")
    .replace(/^:::gallery[^\n]*\n|^:::\s*$/gmu, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/gu, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/gu, "$1 ($2)")
    .replace(/^>\s*\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/gimu, "")
    .split("\n")
    .map(normalizeMarkdownTableLine)
    .filter((line): line is string => line !== null)
    .join("\n");

  let text = normalizedLines
    .replace(/^#{1,6}\s+|^>\s?/gmu, "")
    .replace(/(\*\*|__|==)(.*?)\1/gu, "$2")
    .replace(/(\*|_)(.*?)\1/gu, "$2")
    .replace(/`([^`]+)`/gu, "$1")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();

  if (citations.length > 0) {
    const refs = citations
      .map((cite, idx) =>
        cite.url ? `[${idx + 1}] ${cite.label}: ${cite.url}` : `[${idx + 1}] ${cite.label}`,
      )
      .join("\n");
    text = text ? `${text}\n\n${refs}` : refs;
  }
  return text;
}
