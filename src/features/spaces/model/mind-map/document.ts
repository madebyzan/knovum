import type { Inline, MarkmapNode } from "@markmap/core";
import { parse } from "@markmap/parse";

import { stripCitationMarkers } from "../knowledge/citation-markers";
import { extractBranchResources, type MindMapPromotedMedia, type MindMapRichResourceKind } from "./resources";
import {
  computeSectionEndOffsets,
  extractDirectMarkdownBody,
  extractNodeSectionBodyMarkdown,
  extractRootFallbackMarkdown,
  maskDirectiveBlocksForOutline,
} from "./sections";

export type MindMapViewMode = "document" | "mind-map";

export interface MindMapNodeProjection {
  readonly node: MarkmapNode;
  readonly parentId?: string | undefined;
  readonly siblingIndex: number;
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

export interface ParsedMindMapDocument {
  readonly title: string;
  readonly sourceMarkdown: string;
  readonly root: MarkmapNode;
  readonly totalNodeCount: number;
  readonly recommendedFoldLevel: number | undefined;
  readonly indexById: ReadonlyMap<string, MindMapNodeProjection>;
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
  return nodes.flatMap((node): Inline[] => {
    if (node.type === "text") {
      const cleaned = cleanCanvasText(node.value);
      return cleaned ? [{ ...node, value: cleaned }] : [];
    }
    if ("children" in node && Array.isArray(node.children)) {
      return [{ ...node, children: sanitizeInlineForCanvas(node.children as readonly Inline[]) } as Inline];
    }
    return [node];
  });
}

function sanitizeTreeLabelsForCanvas(node: MarkmapNode) {
  node.content = sanitizeInlineForCanvas(node.content);
  for (const child of node.children) sanitizeTreeLabelsForCanvas(child);
}

function extractInlineText(nodes: readonly Inline[]): string {
  return nodes
    .map((node) => {
      if ("value" in node && typeof node.value === "string") return node.value;
      const tagged = node as { label?: unknown; alt?: unknown; children?: readonly Inline[] };
      if (typeof tagged.label === "string") return tagged.label;
      if (typeof tagged.alt === "string") return tagged.alt;
      return Array.isArray(tagged.children) ? extractInlineText(tagged.children) : "";
    })
    .join("")
    .replace(/\s+/gu, " ")
    .trim();
}

function buildMediaChildNode(parentId: string, index: number, item: MindMapPromotedMedia): MarkmapNode {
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
      node.data.knovumResources = summary.richBlocks satisfies readonly MindMapRichResourceKind[];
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

function collectNodeIndex(inputs: CollectIndexInputs) {
  const indexById = new Map<string, MindMapNodeProjection>();
  let headingCounter = 0;

  const walk = (
    node: MarkmapNode,
    ancestors: readonly string[],
    parent: { readonly id?: string; readonly index: number; readonly headingIndex?: number },
  ) => {
    const depth = ancestors.length;
    const isRoot = depth === 0;
    const headingIndex = node.type === "heading" && node.position ? headingCounter++ : undefined;
    const nearestHeadingIndex = headingIndex ?? parent.headingIndex;
    const label = extractInlineText(node.content) || (isRoot ? inputs.fallbackTitle : "Untitled");

    indexById.set(node.id, {
      node,
      parentId: parent.id,
      siblingIndex: parent.index,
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
    for (let i = 0; i < node.children.length; i += 1) {
      walk(node.children[i]!, nextAncestors, {
        id: node.id,
        index: i,
        ...(nearestHeadingIndex === undefined ? {} : { headingIndex: nearestHeadingIndex }),
      });
    }
  };

  walk(inputs.root, [], { index: 0 });
  return { totalNodeCount: indexById.size, indexById };
}

/**
 * Parses live Markdown into a Mind Map tree rooted at the document title, preserving exact section
 * boundaries, promoting standalone media assets onto branches, and tagging rich-block indicators.
 */
export function buildParsedMindMapDocument(title: string, markdown: string): ParsedMindMapDocument {
  const normalizedTitle = title.trim() || "Untitled";
  const { root } = parse(maskDirectiveBlocksForOutline(markdown));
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
export function extractMindMapBranchBodyMarkdown(parsed: ParsedMindMapDocument, nodeId: string): string {
  const customBody = parsed.customBodyById.get(nodeId);
  if (customBody !== undefined) return customBody;
  const projection = parsed.indexById.get(nodeId);
  if (!projection) return "";
  if (projection.isRoot) return extractRootFallbackMarkdown(parsed.sourceMarkdown, projection.label);
  return extractNodeSectionBodyMarkdown(parsed.sourceMarkdown, projection.node, parsed.sectionEndById);
}
