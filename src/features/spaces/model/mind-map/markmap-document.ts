import type { Inline, MarkmapNode } from "@markmap/core";
import { parse } from "@markmap/parse";

export interface MarkmapNodeIndexEntry {
  readonly node: MarkmapNode;
  readonly label: string;
  readonly depth: number;
  readonly headingIndex?: number | undefined;
  readonly notesCount: number;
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

const AUTO_FOLD_NODE_THRESHOLD = 14;
const AUTO_FOLD_OVERVIEW_DEPTH = 2;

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

function collectNodeIndex(
  root: MarkmapNode,
  fallbackTitle: string,
): { readonly totalNodeCount: number; readonly indexById: Map<string, MarkmapNodeIndexEntry> } {
  const indexById = new Map<string, MarkmapNodeIndexEntry>();
  let headingCounter = 0;

  const walk = (node: MarkmapNode, depth: number) => {
    const isRoot = depth === 0;
    const isDocumentHeading = node.type === "heading" && node.position !== undefined;
    const headingIndex = isDocumentHeading ? headingCounter++ : undefined;
    const label = extractInlineText(node.content) || (isRoot ? fallbackTitle : "Untitled");

    indexById.set(node.id, {
      node,
      label,
      depth,
      headingIndex,
      notesCount: node.notes.length,
      isRoot,
    });
    for (const child of node.children) {
      walk(child, depth + 1);
    }
  };

  walk(root, 0);
  return { totalNodeCount: indexById.size, indexById };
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

/**
 * Parses live Markdown into a Markmap tree rooted at the document title, while preserving
 * exact source offsets and heading indices for Document-view jump-to-heading and branch extraction.
 */
export function buildParsedMarkmapDocument(title: string, markdown: string): ParsedMarkmapDocument {
  const normalizedTitle = title.trim() || "Untitled";
  const { root } = parse(markdown);
  if (root.content.length === 0) {
    root.content = [{ type: "text", value: normalizedTitle }];
  }

  const { totalNodeCount, indexById } = collectNodeIndex(root, normalizedTitle);
  const recommendedFoldLevel =
    totalNodeCount > AUTO_FOLD_NODE_THRESHOLD ? AUTO_FOLD_OVERVIEW_DEPTH : undefined;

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
 * Extracts the exact Markdown source slice owned by a single Markmap node (and its descendants)
 * so users can promote one chosen branch onto the Space canvas without exploding the document.
 */
export function extractMarkmapSubtreeMarkdown(
  parsed: ParsedMarkmapDocument,
  nodeId: string,
): { readonly title: string; readonly markdown: string } | undefined {
  const entry = parsed.indexById.get(nodeId);
  if (!entry) return undefined;

  const start = entry.node.position?.start;
  const end = maxSubtreeEndOffset(entry.node);
  if (typeof start === "number" && typeof end === "number" && end > start) {
    const slice = parsed.sourceMarkdown.slice(start, end).trim();
    if (slice) return { title: entry.label, markdown: slice };
  }

  return { title: entry.label, markdown: `# ${entry.label}` };
}
