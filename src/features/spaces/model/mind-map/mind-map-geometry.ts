import { clamp } from "es-toolkit";

import type {
  MindMapBranch,
  MindMapBranchColorIndex,
  MindMapBranchSide,
  MindMapLayoutNode,
} from "./mind-map-document";

export type MindMapArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export interface MeasuredSubtree {
  readonly branch: MindMapBranch;
  readonly colorIndex: MindMapBranchColorIndex;
  readonly depth: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly subtreeHeightPx: number;
  readonly collapsed: boolean;
  readonly hiddenDescendantCount: number;
  readonly children: readonly MeasuredSubtree[];
}

interface TierBoxSpec {
  readonly fontSizePx: number;
  readonly horizontalChromePx: number;
  readonly minWidthPx: number;
  readonly maxWidthPx: number;
  readonly lineHeightPx: number;
  readonly verticalPaddingPx: number;
}

const ROOT_BOX_SPEC: TierBoxSpec = {
  fontSizePx: 15,
  horizontalChromePx: 36,
  minWidthPx: 148,
  maxWidthPx: 296,
  lineHeightPx: 21,
  verticalPaddingPx: 22,
};

const PRIMARY_BOX_SPEC: TierBoxSpec = {
  fontSizePx: 13.5,
  horizontalChromePx: 34,
  minWidthPx: 128,
  maxWidthPx: 264,
  lineHeightPx: 19,
  verticalPaddingPx: 16,
};

const LEAF_BOX_SPEC: TierBoxSpec = {
  fontSizePx: 13,
  horizontalChromePx: 26,
  minWidthPx: 104,
  maxWidthPx: 256,
  lineHeightPx: 19,
  verticalPaddingPx: 12,
};

export const ROOT_HORIZONTAL_GAP_PX = 68;
const BRANCH_HORIZONTAL_GAP_PX = 48;
export const PRIMARY_VERTICAL_GAP_PX = 22;
const CHILD_VERTICAL_GAP_PX = 10;

const SIGNAL_PILL_EXTRA_PX = 32;
const WIDE_GLYPH_RE = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/u;

function tierBoxSpec(depth: number): TierBoxSpec {
  if (depth === 0) return ROOT_BOX_SPEC;
  return depth === 1 ? PRIMARY_BOX_SPEC : LEAF_BOX_SPEC;
}

function estimateTextWidthPx(text: string, fontSizePx: number): number {
  let units = 0;
  for (const char of text) {
    units += WIDE_GLYPH_RE.test(char) ? 1.02 : 0.56;
  }
  return Math.ceil(units * fontSizePx);
}

export function measureNodeBox(
  title: string,
  depth: number,
  hasSignalPill: boolean,
): { readonly widthPx: number; readonly heightPx: number } {
  const spec = tierBoxSpec(depth);
  const signalExtraPx = hasSignalPill ? SIGNAL_PILL_EXTRA_PX : 0;
  const rawTextWidthPx = estimateTextWidthPx(title, spec.fontSizePx);
  const widthPx = clamp(
    rawTextWidthPx + spec.horizontalChromePx + signalExtraPx,
    spec.minWidthPx,
    spec.maxWidthPx,
  );
  const availableTextPx = Math.max(48, widthPx - spec.horizontalChromePx - signalExtraPx);
  const lineCount = clamp(Math.ceil(rawTextWidthPx / availableTextPx), 1, 2);
  return { widthPx, heightPx: lineCount * spec.lineHeightPx + spec.verticalPaddingPx };
}

function countAllDescendants(branch: MindMapBranch): number {
  let total = 0;
  for (const child of branch.children) total += 1 + countAllDescendants(child);
  return total;
}

export function verticalGapForDepth(depth: number): number {
  return depth === 0 ? PRIMARY_VERTICAL_GAP_PX : CHILD_VERTICAL_GAP_PX;
}

export function horizontalGapForDepth(depth: number): number {
  return depth === 0 ? ROOT_HORIZONTAL_GAP_PX : BRANCH_HORIZONTAL_GAP_PX;
}

export function sumSubtreeHeightsPx(items: readonly MeasuredSubtree[], gapPx: number): number {
  if (!items.length) return 0;
  let total = 0;
  for (let index = 0; index < items.length; index += 1) {
    total += items[index]!.subtreeHeightPx;
    if (index > 0) total += gapPx;
  }
  return total;
}

export function measureBranchSubtree(
  branch: MindMapBranch,
  depth: number,
  colorIndex: MindMapBranchColorIndex,
  collapsedIds: ReadonlySet<string>,
): MeasuredSubtree {
  const hasSignal = branch.citationIndices.length > 0 || branch.staleCitationCount > 0;
  const { widthPx, heightPx } = measureNodeBox(branch.title, depth, hasSignal);
  const collapsed = branch.children.length > 0 && collapsedIds.has(branch.id);
  const children = collapsed
    ? []
    : branch.children.map((child) => measureBranchSubtree(child, depth + 1, colorIndex, collapsedIds));
  const childrenHeightPx = sumSubtreeHeightsPx(children, verticalGapForDepth(depth));
  return {
    branch,
    colorIndex,
    depth,
    widthPx,
    heightPx,
    subtreeHeightPx: Math.max(heightPx, childrenHeightPx),
    collapsed,
    hiddenDescendantCount: collapsed ? countAllDescendants(branch) : 0,
    children,
  };
}

export function connectorBezierPath(
  source: { readonly x: number; readonly y: number },
  target: { readonly x: number; readonly y: number },
): string {
  const dx = target.x - source.x;
  const handle = Math.max(24, Math.abs(dx) * 0.48);
  const direction = dx >= 0 ? 1 : -1;
  const c1x = source.x + handle * direction;
  const c2x = target.x - handle * direction;
  return `M ${source.x.toFixed(1)} ${source.y.toFixed(1)} C ${c1x.toFixed(1)} ${source.y.toFixed(1)}, ${c2x.toFixed(1)} ${target.y.toFixed(1)}, ${target.x.toFixed(1)} ${target.y.toFixed(1)}`;
}

function resolveVerticalNeighbor(
  nodes: readonly MindMapLayoutNode[],
  current: MindMapLayoutNode,
  step: -1 | 1,
): string | undefined {
  const siblings = nodes
    .filter((node) => node.parentId === current.parentId && node.side === current.side)
    .toSorted((a, b) => a.yPx - b.yPx);
  const index = siblings.findIndex((node) => node.id === current.id);
  return siblings[index + step]?.id;
}

function resolveRootHorizontalNeighbor(
  nodes: readonly MindMapLayoutNode[],
  rootId: string,
  targetSide: MindMapBranchSide,
): string | undefined {
  const sideChildren = nodes
    .filter((node) => node.parentId === rootId && node.side === targetSide)
    .toSorted((a, b) => a.yPx - b.yPx);
  return sideChildren[Math.floor(sideChildren.length / 2)]?.id;
}

function resolveHorizontalNeighbor(
  nodes: readonly MindMapLayoutNode[],
  current: MindMapLayoutNode,
  key: "ArrowLeft" | "ArrowRight",
): string | undefined {
  if (current.depth === 0) {
    return resolveRootHorizontalNeighbor(nodes, current.id, key === "ArrowLeft" ? "left" : "right");
  }
  const outwardKey = current.side === "left" ? "ArrowLeft" : "ArrowRight";
  if (key !== outwardKey) return current.parentId;
  return nodes.filter((node) => node.parentId === current.id).toSorted((a, b) => a.yPx - b.yPx)[0]?.id;
}

/** Resolves spatial arrow-key navigation respecting balanced left/right mind-map sides. */
export function resolveMindMapArrowNeighbor(
  nodes: readonly MindMapLayoutNode[],
  currentId: string,
  key: MindMapArrowKey,
): string | undefined {
  const current = nodes.find((node) => node.id === currentId);
  if (!current) return undefined;
  if (key === "ArrowUp") return resolveVerticalNeighbor(nodes, current, -1);
  if (key === "ArrowDown") return resolveVerticalNeighbor(nodes, current, 1);
  return resolveHorizontalNeighbor(nodes, current, key);
}
