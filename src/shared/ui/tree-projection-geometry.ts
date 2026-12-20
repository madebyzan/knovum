import type { StrictOmit } from "../contracts/strict-omit";

export type TreeProjectionTone = "neutral" | "accent" | "success" | "warning" | "danger";

export type TreeDropPosition = "before" | "after" | "inside";

export interface TreeProjectionBadge {
  readonly label: string;
  readonly tone: TreeProjectionTone;
}

export interface TreeProjectionItem {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly level?: number | undefined;
  readonly edgeLabel?: string | undefined;
  readonly edgeTone?: TreeProjectionTone | undefined;
  readonly badges?: readonly TreeProjectionBadge[] | undefined;
  readonly children: readonly TreeProjectionItem[];
}

export type TreeProjectionCenter = StrictOmit<TreeProjectionItem, "children">;

export interface TreeLayoutNode {
  readonly id: string;
  readonly item: TreeProjectionItem;
  readonly side: "center" | "left" | "right";
  readonly depth: number;
  readonly xPx: number;
  readonly yPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly hasChildren: boolean;
  readonly collapsed: boolean;
  readonly hiddenDescendantCount: number;
}

export interface TreeLayoutEdge {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly path: string;
  readonly label?: string | undefined;
  readonly labelX: number;
  readonly labelY: number;
  readonly tone: TreeProjectionTone;
}

export interface TreeLayoutGeometry {
  readonly nodes: readonly TreeLayoutNode[];
  readonly edges: readonly TreeLayoutEdge[];
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface TreeLayoutOptions {
  readonly collapsedIds?: ReadonlySet<string> | undefined;
  readonly nodeWidthPx?: number | undefined;
  readonly nodeHeightPx?: number | undefined;
  readonly horizontalGapPx?: number | undefined;
  readonly verticalGapPx?: number | undefined;
  readonly paddingPx?: number | undefined;
}

export interface ResolvedLayoutConfig {
  readonly collapsedIds: ReadonlySet<string>;
  readonly nodeWidthPx: number;
  readonly nodeHeightPx: number;
  readonly horizontalGapPx: number;
  readonly verticalGapPx: number;
  readonly paddingPx: number;
}

export interface SubtreeMeasurement {
  readonly item: TreeProjectionItem;
  readonly heightPx: number;
  readonly subtreeHeightPx: number;
  readonly collapsed: boolean;
  readonly hiddenDescendantCount: number;
  readonly children: readonly SubtreeMeasurement[];
}

export function resolveLayoutConfig(options: TreeLayoutOptions): ResolvedLayoutConfig {
  return {
    collapsedIds: options.collapsedIds ?? new Set<string>(),
    nodeWidthPx: options.nodeWidthPx ?? 216,
    nodeHeightPx: options.nodeHeightPx ?? 48,
    horizontalGapPx: options.horizontalGapPx ?? 64,
    verticalGapPx: options.verticalGapPx ?? 16,
    paddingPx: options.paddingPx ?? 32,
  };
}

function countDescendants(item: TreeProjectionItem): number {
  let total = 0;
  for (const child of item.children) total += 1 + countDescendants(child);
  return total;
}

export function estimateNodeHeightPx(item: TreeProjectionItem, baseHeightPx: number): number {
  const hasExtras = Boolean(item.subtitle || item.badges?.length);
  return hasExtras ? baseHeightPx + 18 : baseHeightPx;
}

export function bezierConnectorPath(
  source: { readonly x: number; readonly y: number },
  target: { readonly x: number; readonly y: number },
): string {
  const deltaX = (target.x - source.x) * 0.5;
  return `M ${source.x} ${source.y} C ${source.x + deltaX} ${source.y}, ${target.x - deltaX} ${target.y}, ${target.x} ${target.y}`;
}

export function sumBranchHeightsPx(
  measurements: readonly SubtreeMeasurement[],
  verticalGapPx: number,
): number {
  if (!measurements.length) return 0;
  return (
    measurements.reduce((sum, item) => sum + item.subtreeHeightPx, 0) +
    verticalGapPx * (measurements.length - 1)
  );
}

export function measureSubtree(item: TreeProjectionItem, config: ResolvedLayoutConfig): SubtreeMeasurement {
  const heightPx = estimateNodeHeightPx(item, config.nodeHeightPx);
  const collapsed = config.collapsedIds.has(item.id) && item.children.length > 0;
  const hiddenDescendantCount = collapsed ? countDescendants(item) : 0;
  if (collapsed || item.children.length === 0) {
    return { item, heightPx, subtreeHeightPx: heightPx, collapsed, hiddenDescendantCount, children: [] };
  }
  const children = item.children.map((child) => measureSubtree(child, config));
  const childrenHeightPx = sumBranchHeightsPx(children, config.verticalGapPx);
  return {
    item,
    heightPx,
    subtreeHeightPx: Math.max(heightPx, childrenHeightPx),
    collapsed,
    hiddenDescendantCount,
    children,
  };
}

export function normalizeGeometry(
  nodes: readonly TreeLayoutNode[],
  edges: readonly TreeLayoutEdge[],
  paddingPx: number,
): TreeLayoutGeometry {
  if (!nodes.length) return { nodes: [], edges: [], widthPx: paddingPx * 2, heightPx: paddingPx * 2 };
  const minX = Math.min(...nodes.map((node) => node.xPx));
  const minY = Math.min(...nodes.map((node) => node.yPx));
  const shiftX = paddingPx - minX;
  const shiftY = paddingPx - minY;
  const shiftedNodes = nodes.map((node) => ({
    ...node,
    xPx: Math.round(node.xPx + shiftX),
    yPx: Math.round(node.yPx + shiftY),
  }));
  const nodeById = new Map(shiftedNodes.map((node) => [node.id, node]));
  const shiftedEdges = edges.map((edge) => shiftEdge(edge, nodeById));
  const maxX = Math.max(...shiftedNodes.map((node) => node.xPx + node.widthPx));
  const maxY = Math.max(...shiftedNodes.map((node) => node.yPx + node.heightPx));
  return {
    nodes: shiftedNodes,
    edges: shiftedEdges,
    widthPx: Math.round(maxX + paddingPx),
    heightPx: Math.round(maxY + paddingPx),
  };
}

function shiftEdge(edge: TreeLayoutEdge, nodeById: ReadonlyMap<string, TreeLayoutNode>): TreeLayoutEdge {
  const source = nodeById.get(edge.sourceId);
  const target = nodeById.get(edge.targetId);
  if (!source || !target) return edge;
  const isLeft = target.side === "left";
  const sourcePt = {
    x: isLeft ? source.xPx : source.xPx + source.widthPx,
    y: source.yPx + source.heightPx / 2,
  };
  const targetPt = {
    x: isLeft ? target.xPx + target.widthPx : target.xPx,
    y: target.yPx + target.heightPx / 2,
  };
  return {
    ...edge,
    path: bezierConnectorPath(sourcePt, targetPt),
    labelX: Math.round((sourcePt.x + targetPt.x) / 2),
    labelY: Math.round((sourcePt.y + targetPt.y) / 2 - 6),
  };
}
