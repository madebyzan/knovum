import type { MarkmapNode } from "@markmap/core";

import { stripCitationMarkers } from "../knowledge/citation-markers";

const LIST_MARKER_PREFIX = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/u;

function resolveNodeEndOffset(
  node: MarkmapNode,
  nextBoundary: number,
  sourceLength: number,
): number | undefined {
  if (node.type === "root") return sourceLength;
  if (node.type === "heading") return nextBoundary;
  return node.position ? Math.max(node.position.end, nextBoundary) : undefined;
}

/**
 * Computes exact source-markdown end offsets for every node in preorder:
 * a heading section extends up to the start of the next non-descendant node (capturing all
 * paragraphs, media, directives, tables, code, and `<details>` whose positions `@markmap/parse` strips).
 */
export function computeSectionEndOffsets(root: MarkmapNode, sourceLength: number): Map<string, number> {
  const ends = new Map<string, number>();

  const walk = (node: MarkmapNode, nextBoundary: number) => {
    const positioned = node.children.filter((child) => child.position !== undefined);
    for (let i = 0; i < positioned.length; i += 1) {
      const child = positioned[i]!;
      const siblingStart = positioned[i + 1]?.position?.start ?? nextBoundary;
      const childBoundary = child.type === "heading" ? siblingStart : (child.position?.end ?? siblingStart);
      walk(child, childBoundary);
    }
    const resolvedEnd = resolveNodeEndOffset(node, nextBoundary, sourceLength);
    if (resolvedEnd !== undefined) ends.set(node.id, resolvedEnd);
  };

  walk(root, sourceLength);
  return ends;
}

function resolveDirectBodyStart(sourceMarkdown: string, node: MarkmapNode): number | undefined {
  if (node.type === "root") return 0;
  if (!node.position) return undefined;
  if (node.type === "heading") return node.position.end;
  const newline = sourceMarkdown.indexOf("\n", node.position.start);
  return newline === -1 || newline >= node.position.end ? node.position.end : newline + 1;
}

function dedentMarkdownBlock(markdown: string): string {
  const lines = markdown.split(/\r?\n/u);
  let minIndent = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    if (!line.trim()) continue;
    const indent = line.length - line.trimStart().length;
    if (indent < minIndent) minIndent = indent;
  }
  if (!Number.isFinite(minIndent) || minIndent <= 0) return markdown.trim();
  return lines
    .map((line) => (line.trim() ? line.slice(minIndent) : ""))
    .join("\n")
    .trim();
}

function collectGapSegments(
  sourceMarkdown: string,
  range: { readonly start: number; readonly end: number },
  children: readonly MarkmapNode[],
  sectionEndById: ReadonlyMap<string, number>,
): string[] {
  let cursor = range.start;
  const segments: string[] = [];
  for (const child of children) {
    const childStart = child.position?.start;
    const childEnd = sectionEndById.get(child.id);
    if (typeof childStart !== "number" || typeof childEnd !== "number") continue;
    if (childStart > cursor) {
      const gap = sourceMarkdown.slice(cursor, childStart).trim();
      if (gap) segments.push(gap);
    }
    cursor = Math.max(cursor, childEnd);
  }
  if (range.end > cursor) {
    const tail = sourceMarkdown.slice(cursor, range.end).trim();
    if (tail) segments.push(tail);
  }
  return segments;
}

/** Extracts only the Markdown directly owned by `node`, subtracting all child heading/list ranges. */
export function extractDirectMarkdownBody(
  sourceMarkdown: string,
  node: MarkmapNode,
  sectionEndById: ReadonlyMap<string, number>,
): string {
  const bodyStart = resolveDirectBodyStart(sourceMarkdown, node);
  const sectionEnd = sectionEndById.get(node.id);
  if (bodyStart === undefined || sectionEnd === undefined || sectionEnd <= bodyStart) return "";
  const joined = collectGapSegments(
    sourceMarkdown,
    { start: bodyStart, end: sectionEnd },
    node.children,
    sectionEndById,
  ).join("\n\n");
  return node.type === "listItem" ? dedentMarkdownBlock(joined) : joined;
}

function stripLeadingNodeHeaderLine(slice: string, nodeType: string): string {
  const newlineIndex = slice.indexOf("\n");
  if (newlineIndex === -1) {
    return nodeType === "heading" ? "" : slice.replace(LIST_MARKER_PREFIX, "").trim();
  }
  return dedentMarkdownBlock(slice.slice(newlineIndex + 1));
}

export function extractRootFallbackMarkdown(sourceMarkdown: string, rootLabel: string): string {
  const trimmed = sourceMarkdown.trim();
  const firstLine = trimmed.split(/\r?\n/u)[0] ?? "";
  const matchesTitle =
    /^#\s+/u.test(firstLine) && stripCitationMarkers(firstLine.replace(/^#\s+/u, "")).trim() === rootLabel;
  return matchesTitle ? stripLeadingNodeHeaderLine(trimmed, "heading") : trimmed;
}

function isLeafListItem(node: MarkmapNode): boolean {
  return node.type !== "heading" && node.notes.length === 0 && node.children.length === 0;
}

export function extractNodeSectionBodyMarkdown(
  sourceMarkdown: string,
  node: MarkmapNode,
  sectionEndById: ReadonlyMap<string, number>,
): string {
  const start = node.position?.start;
  const end = sectionEndById.get(node.id) ?? node.position?.end;
  if (typeof start !== "number" || typeof end !== "number" || end <= start) return "";
  const slice = sourceMarkdown.slice(start, end).trim();
  if (!slice) return "";
  return isLeafListItem(node)
    ? slice.replace(LIST_MARKER_PREFIX, "").trim()
    : stripLeadingNodeHeaderLine(slice, node.type);
}
