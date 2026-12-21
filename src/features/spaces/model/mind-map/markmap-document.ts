import type { Inline, MarkmapNode } from "@markmap/core";
import { parse } from "@markmap/parse";

import { stripCitationMarkers } from "../knowledge/citation-markers";
import {
  extractBranchResources,
  type MarkmapPromotedMedia,
  type MarkmapRichResourceKind,
} from "./markmap-resources";
import {
  computeSectionEndOffsets,
  extractDirectMarkdownBody,
  extractNodeSectionBodyMarkdown,
  extractRootFallbackMarkdown,
} from "./markmap-sections";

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
  /** True when the node carries body notes, media, rich blocks, or citations viewable in the Inspector. */
  readonly hasInspectorContent: boolean;
  readonly isRoot: boolean;
  readonly isMediaNode: boolean;
}

export interface ParsedMarkmapDocument {
  readonly title: string;
  readonly sourceMarkdown: string;
  readonly root: MarkmapNode;
  readonly totalNodeCount: number;
  readonly recommendedFoldLevel: number | undefined;
  readonly indexById: ReadonlyMap<string, MarkmapNodeIndexEntry>;
  readonly sectionEndById: ReadonlyMap<string, number>;
  readonly customBodyById: ReadonlyMap<string, string>;
}

const AUTO_FOLD_OVERVIEW_THRESHOLD = 14;
const AUTO_FOLD_CHAPTER_THRESHOLD = 45;
const CITATION_PATTERN = /\[C[1-9]\d*\]/u;
const WIKILINK_DISPLAY_RE = /\[\[([^[\]|\r\n]+?)(?:\|([^[\]|\r\n]+?))?\]\]/gu;

function resolveRecommendedFoldLevel(totalNodeCount: number): number | undefined {
  if (totalNodeCount > AUTO_FOLD_CHAPTER_THRESHOLD) return 1;
  if (totalNodeCount > AUTO_FOLD_OVERVIEW_THRESHOLD) return 2;
  return undefined;
}

function cleanCanvasText(raw: string): string {
  return stripCitationMarkers(
    raw.replace(WIKILINK_DISPLAY_RE, (_full, target: string, alias?: string) => (alias ?? target).trim()),
  );
}

function sanitizeInlineForCanvas(nodes: readonly Inline[]): Inline[] {
  const result: Inline[] = [];
  for (const node of nodes) {
    if (node.type === "text") {
      const cleaned = cleanCanvasText(node.value);
      if (cleaned) result.push({ ...node, value: cleaned });
      continue;
    }
    if ("children" in node && Array.isArray(node.children)) {
      result.push({
        ...node,
        children: sanitizeInlineForCanvas(node.children as readonly Inline[]),
      } as Inline);
      continue;
    }
    result.push(node);
  }
  return result;
}

function sanitizeTreeLabelsForCanvas(node: MarkmapNode) {
  node.content = sanitizeInlineForCanvas(node.content);
  for (const child of node.children) sanitizeTreeLabelsForCanvas(child);
}

function extractInlineText(nodes: readonly Inline[]): string {
  return nodes
    .map((node) => {
      if ("value" in node && typeof node.value === "string") return node.value;
      if ("label" in node && typeof (node as { label?: unknown }).label === "string") {
        return String((node as { label: string }).label);
      }
      if ("alt" in node && typeof node.alt === "string") return node.alt;
      return "children" in node && Array.isArray(node.children)
        ? extractInlineText(node.children as readonly Inline[])
        : "";
    })
    .join("")
    .replace(/\s+/gu, " ")
    .trim();
}

function buildMediaChildNode(parentId: string, index: number, item: MarkmapPromotedMedia): MarkmapNode {
  const isVisual = item.kind === "image" || item.kind === "gallery";
  const content: Inline[] = isVisual
    ? [
        {
          type: "image",
          url: item.url,
          alt: item.label,
          ...(item.galleryCount ? { data: { galleryCount: item.galleryCount } } : {}),
        } as Inline,
      ]
    : [
        {
          type: "knovumMediaBadge",
          mediaKind: item.kind,
          label: item.label,
          url: item.url,
        } as unknown as Inline,
      ];
  return {
    id: `${parentId}::media-${index}`,
    type: "media" as MarkmapNode["type"],
    content,
    notes: [],
    data: { knovumMediaKind: item.kind },
    children: [],
  };
}

function enrichTreeWithResources(
  root: MarkmapNode,
  sourceMarkdown: string,
  sectionEndById: ReadonlyMap<string, number>,
) {
  const directBodyById = new Map<string, string>();
  const customBodyById = new Map<string, string>();
  const walk = (node: MarkmapNode) => {
    const directBody = extractDirectMarkdownBody(sourceMarkdown, node, sectionEndById);
    directBodyById.set(node.id, directBody);
    for (const child of node.children) walk(child);
    const summary = extractBranchResources(directBody);
    if (summary.richBlocks.length > 0) {
      node.data.knovumResources = summary.richBlocks satisfies readonly MarkmapRichResourceKind[];
    }
    if (!summary.media.length) return;
    const mediaNodes = summary.media.map((item, idx) => {
      const mediaNode = buildMediaChildNode(node.id, idx, item);
      customBodyById.set(mediaNode.id, item.rawMarkdown);
      return mediaNode;
    });
    node.children = [...mediaNodes, ...node.children];
  };
  walk(root);
  return { directBodyById, customBodyById };
}

function hasInspectorBody(
  node: MarkmapNode,
  directBody: string,
  sourceMarkdown: string,
  hasCustomBody: boolean,
): boolean {
  if ((node.type as string) === "media" || hasCustomBody || directBody.length > 0) return true;
  if (!node.position) return false;
  return CITATION_PATTERN.test(sourceMarkdown.slice(node.position.start, node.position.end));
}

interface CollectIndexInputs {
  readonly root: MarkmapNode;
  readonly fallbackTitle: string;
  readonly sourceMarkdown: string;
  readonly directBodyById: ReadonlyMap<string, string>;
  readonly customBodyById: ReadonlyMap<string, string>;
}

function collectNodeIndex(inputs: CollectIndexInputs): {
  readonly totalNodeCount: number;
  readonly indexById: Map<string, MarkmapNodeIndexEntry>;
} {
  const indexById = new Map<string, MarkmapNodeIndexEntry>();
  let headingCounter = 0;

  const walk = (
    node: MarkmapNode,
    depth: number,
    ancestors: readonly string[],
    ancestorHeadingIndex: number | undefined,
  ) => {
    const isRoot = depth === 0;
    const headingIndex =
      node.type === "heading" && node.position !== undefined ? headingCounter++ : undefined;
    const nearestHeadingIndex = headingIndex ?? ancestorHeadingIndex;
    const label = extractInlineText(node.content) || (isRoot ? inputs.fallbackTitle : "Untitled");

    indexById.set(node.id, {
      node,
      label,
      breadcrumbs: depth > 1 ? ancestors.slice(1) : [],
      depth,
      headingIndex,
      nearestHeadingIndex,
      notesCount: node.notes.length,
      childCount: node.children.length,
      hasInspectorContent: hasInspectorBody(
        node,
        inputs.directBodyById.get(node.id) ?? "",
        inputs.sourceMarkdown,
        inputs.customBodyById.has(node.id),
      ),
      isRoot,
      isMediaNode: (node.type as string) === "media",
    });
    const nextAncestors = [...ancestors, label];
    for (const child of node.children) walk(child, depth + 1, nextAncestors, nearestHeadingIndex);
  };

  walk(inputs.root, 0, [], undefined);
  return { totalNodeCount: indexById.size, indexById };
}

/**
 * Parses live Markdown into a Markmap tree rooted at the document title, preserving exact section
 * boundaries, promoting standalone media assets onto branches, and tagging rich-block indicators.
 */
export function buildParsedMarkmapDocument(title: string, markdown: string): ParsedMarkmapDocument {
  const normalizedTitle = title.trim() || "Untitled";
  const { root } = parse(markdown);
  sanitizeTreeLabelsForCanvas(root);
  if (root.content.length === 0) {
    root.content = [{ type: "text", value: normalizedTitle }];
  }

  const sectionEndById = computeSectionEndOffsets(root, markdown.length);
  const { directBodyById, customBodyById } = enrichTreeWithResources(root, markdown, sectionEndById);
  if (root.children.length > 0 && directBodyById.get(root.id)) {
    customBodyById.set(root.id, directBodyById.get(root.id)!);
  }
  const { totalNodeCount, indexById } = collectNodeIndex({
    root,
    fallbackTitle: normalizedTitle,
    sourceMarkdown: markdown,
    directBodyById,
    customBodyById,
  });

  return {
    title: normalizedTitle,
    sourceMarkdown: markdown,
    root,
    totalNodeCount,
    recommendedFoldLevel: resolveRecommendedFoldLevel(totalNodeCount),
    indexById,
    sectionEndById,
    customBodyById,
  };
}

/**
 * Extracts the readable Markdown body beneath a selected node for the Mind Map Branch Inspector,
 * omitting redundant leading heading lines while preserving full paragraphs, media, tables, and citations.
 */
export function extractMarkmapBranchBodyMarkdown(parsed: ParsedMarkmapDocument, nodeId: string): string {
  const customBody = parsed.customBodyById.get(nodeId);
  if (customBody !== undefined) return customBody;
  const entry = parsed.indexById.get(nodeId);
  if (!entry) return "";
  if (entry.isRoot) return extractRootFallbackMarkdown(parsed.sourceMarkdown, entry.label);
  return extractNodeSectionBodyMarkdown(parsed.sourceMarkdown, entry.node, parsed.sectionEndById);
}
