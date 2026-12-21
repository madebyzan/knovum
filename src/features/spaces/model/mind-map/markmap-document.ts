import type { Inline, MarkmapNode } from "@markmap/core";
import { parse } from "@markmap/parse";

import { stripCitationMarkers } from "../knowledge/citation-markers";

export interface MarkmapNodeIndexEntry {
  readonly node: MarkmapNode;
  readonly label: string;
  readonly breadcrumbs: readonly string[];
  readonly depth: number;
  readonly headingIndex?: number | undefined;
  /** Heading index of this node or its nearest ancestor heading for Document-view section jumping. */
  readonly nearestHeadingIndex?: number | undefined;
  readonly notesCount: number;
  readonly childCount: number;
  /** True when the node carries body notes or citations not directly visible on the Mind Map node. */
  readonly hasInspectorContent: boolean;
  readonly isRoot: boolean;
}

export interface ParsedMarkmapDocument {
  readonly title: string;
  readonly sourceMarkdown: string;
  readonly root: MarkmapNode;
  readonly totalNodeCount: number;
  readonly recommendedFoldLevel: number | undefined;
  readonly indexById: ReadonlyMap<string, MarkmapNodeIndexEntry>;
}

const AUTO_FOLD_OVERVIEW_THRESHOLD = 14;
const AUTO_FOLD_CHAPTER_THRESHOLD = 45;
const AUTO_FOLD_OVERVIEW_DEPTH = 2;
const AUTO_FOLD_CHAPTER_DEPTH = 1;
const LIST_MARKER_PREFIX = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/u;
const CITATION_PATTERN = /\[C[1-9]\d*\]/u;

function resolveRecommendedFoldLevel(totalNodeCount: number): number | undefined {
  if (totalNodeCount > AUTO_FOLD_CHAPTER_THRESHOLD) return AUTO_FOLD_CHAPTER_DEPTH;
  if (totalNodeCount > AUTO_FOLD_OVERVIEW_THRESHOLD) return AUTO_FOLD_OVERVIEW_DEPTH;
  return undefined;
}

function sanitizeInlineForCanvas(nodes: readonly Inline[]): Inline[] {
  const result: Inline[] = [];
  for (const node of nodes) {
    if (node.type === "text") {
      const cleaned = stripCitationMarkers(node.value);
      if (cleaned) result.push({ ...node, value: cleaned });
      continue;
    }
    if ("children" in node && Array.isArray(node.children)) {
      const cleanedChildren = sanitizeInlineForCanvas(node.children as readonly Inline[]);
      result.push({ ...node, children: cleanedChildren } as Inline);
      continue;
    }
    result.push(node);
  }
  return result;
}

function sanitizeTreeLabelsForCanvas(node: MarkmapNode) {
  node.content = sanitizeInlineForCanvas(node.content);
  for (const child of node.children) {
    sanitizeTreeLabelsForCanvas(child);
  }
}

function extractInlineText(nodes: readonly Inline[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    if ("value" in node && typeof node.value === "string") {
      parts.push(node.value);
    } else if ("alt" in node && typeof node.alt === "string") {
      parts.push(node.alt);
    } else if ("children" in node && Array.isArray(node.children)) {
      parts.push(extractInlineText(node.children as readonly Inline[]));
    }
  }
  return parts.join("").replace(/\s+/gu, " ").trim();
}

function maxSubtreeEndOffset(node: MarkmapNode): number | undefined {
  let maxEnd = node.position?.end;
  for (const note of node.notes) {
    const noteEnd = note.block.position?.end?.offset;
    if (typeof noteEnd === "number") {
      maxEnd = maxEnd === undefined ? noteEnd : Math.max(maxEnd, noteEnd);
    }
  }
  for (const child of node.children) {
    const childEnd = maxSubtreeEndOffset(child);
    if (childEnd !== undefined) {
      maxEnd = maxEnd === undefined ? childEnd : Math.max(maxEnd, childEnd);
    }
  }
  return maxEnd;
}

function sliceNodeSourceMarkdown(sourceMarkdown: string, node: MarkmapNode): string {
  const start = node.position?.start;
  const end = maxSubtreeEndOffset(node);
  if (typeof start !== "number" || typeof end !== "number" || end <= start) return "";
  return sourceMarkdown.slice(start, end).trim();
}

function hasHiddenInspectorContent(node: MarkmapNode, sourceMarkdown: string): boolean {
  if (node.notes.length > 0) return true;
  const slice = sliceNodeSourceMarkdown(sourceMarkdown, node);
  return CITATION_PATTERN.test(slice);
}

function collectNodeIndex(
  root: MarkmapNode,
  fallbackTitle: string,
  sourceMarkdown: string,
): { readonly totalNodeCount: number; readonly indexById: Map<string, MarkmapNodeIndexEntry> } {
  const indexById = new Map<string, MarkmapNodeIndexEntry>();
  let headingCounter = 0;

  const walk = (
    node: MarkmapNode,
    depth: number,
    ancestors: readonly string[],
    ancestorHeadingIndex: number | undefined,
  ) => {
    const isRoot = depth === 0;
    const isDocumentHeading = node.type === "heading" && node.position !== undefined;
    const headingIndex = isDocumentHeading ? headingCounter++ : undefined;
    const nearestHeadingIndex = headingIndex ?? ancestorHeadingIndex;
    const label = extractInlineText(node.content) || (isRoot ? fallbackTitle : "Untitled");

    indexById.set(node.id, {
      node,
      label,
      breadcrumbs: depth > 1 ? ancestors.slice(1) : [],
      depth,
      headingIndex,
      nearestHeadingIndex,
      notesCount: node.notes.length,
      childCount: node.children.length,
      hasInspectorContent: !isRoot && hasHiddenInspectorContent(node, sourceMarkdown),
      isRoot,
    });
    const nextAncestors = [...ancestors, label];
    for (const child of node.children) {
      walk(child, depth + 1, nextAncestors, nearestHeadingIndex);
    }
  };

  walk(root, 0, [], undefined);
  return { totalNodeCount: indexById.size, indexById };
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

function stripLeadingNodeHeaderLine(slice: string, nodeType: string): string {
  const newlineIndex = slice.indexOf("\n");
  if (newlineIndex === -1) {
    return nodeType === "heading" ? "" : slice.replace(LIST_MARKER_PREFIX, "").trim();
  }
  return dedentMarkdownBlock(slice.slice(newlineIndex + 1));
}

function extractRootBodyMarkdown(sourceMarkdown: string, rootLabel: string): string {
  const trimmed = sourceMarkdown.trim();
  const firstLine = trimmed.split(/\r?\n/u)[0] ?? "";
  const matchesTitle =
    /^#\s+/u.test(firstLine) && stripCitationMarkers(firstLine.replace(/^#\s+/u, "")).trim() === rootLabel;
  return matchesTitle ? stripLeadingNodeHeaderLine(trimmed, "heading") : trimmed;
}

/**
 * Parses live Markdown into a Markmap tree rooted at the document title, while preserving
 * exact source offsets and heading indices for Document-view section jumping and branch reading.
 */
export function buildParsedMarkmapDocument(title: string, markdown: string): ParsedMarkmapDocument {
  const normalizedTitle = title.trim() || "Untitled";
  const { root } = parse(markdown);
  sanitizeTreeLabelsForCanvas(root);
  if (root.content.length === 0) {
    root.content = [{ type: "text", value: normalizedTitle }];
  }

  const { totalNodeCount, indexById } = collectNodeIndex(root, normalizedTitle, markdown);
  const recommendedFoldLevel = resolveRecommendedFoldLevel(totalNodeCount);

  return {
    title: normalizedTitle,
    sourceMarkdown: markdown,
    root,
    totalNodeCount,
    recommendedFoldLevel,
    indexById,
  };
}

/**
 * Extracts the readable Markdown body beneath a selected node for the Mind Map Branch Inspector,
 * omitting redundant leading heading lines while preserving full paragraphs, lists, tables, and citations.
 */
export function extractMarkmapBranchBodyMarkdown(parsed: ParsedMarkmapDocument, nodeId: string): string {
  const entry = parsed.indexById.get(nodeId);
  if (!entry) return "";
  if (entry.isRoot) return extractRootBodyMarkdown(parsed.sourceMarkdown, entry.label);

  const slice = sliceNodeSourceMarkdown(parsed.sourceMarkdown, entry.node);
  if (!slice) return "";
  if (entry.node.type !== "heading" && entry.notesCount === 0 && entry.childCount === 0) {
    return slice.replace(LIST_MARKER_PREFIX, "").trim();
  }
  return stripLeadingNodeHeaderLine(slice, entry.node.type);
}
