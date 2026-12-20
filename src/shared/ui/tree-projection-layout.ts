import {
  bezierConnectorPath,
  estimateNodeHeightPx,
  measureSubtree,
  normalizeGeometry,
  resolveLayoutConfig,
  sumBranchHeightsPx,
  type ResolvedLayoutConfig,
  type SubtreeMeasurement,
  type TreeLayoutEdge,
  type TreeLayoutGeometry,
  type TreeLayoutNode,
  type TreeLayoutOptions,
  type TreeProjectionCenter,
  type TreeProjectionItem,
} from "./tree-projection-geometry";

interface PlacementInput {
  readonly measurement: SubtreeMeasurement;
  readonly side: "center" | "left" | "right";
  readonly depth: number;
  readonly originX: number;
  readonly topY: number;
  readonly parentAnchor?: { readonly id: string; readonly x: number; readonly y: number } | undefined;
}

interface PlacementCollector {
  readonly config: ResolvedLayoutConfig;
  readonly nodes: TreeLayoutNode[];
  readonly edges: TreeLayoutEdge[];
}

function placeSubtree(input: PlacementInput, collector: PlacementCollector) {
  const { measurement, side, depth, originX, topY, parentAnchor } = input;
  const { config, nodes, edges } = collector;
  const nodeY = topY + (measurement.subtreeHeightPx - measurement.heightPx) / 2;
  const nodeCenterY = nodeY + measurement.heightPx / 2;

  nodes.push({
    id: measurement.item.id,
    item: measurement.item,
    side,
    depth,
    xPx: originX,
    yPx: nodeY,
    widthPx: config.nodeWidthPx,
    heightPx: measurement.heightPx,
    hasChildren: measurement.item.children.length > 0,
    collapsed: measurement.collapsed,
    hiddenDescendantCount: measurement.hiddenDescendantCount,
  });

  if (parentAnchor) {
    const targetX = side === "left" ? originX + config.nodeWidthPx : originX;
    edges.push({
      id: `${parentAnchor.id}->${measurement.item.id}`,
      sourceId: parentAnchor.id,
      targetId: measurement.item.id,
      path: bezierConnectorPath(parentAnchor, { x: targetX, y: nodeCenterY }),
      label: measurement.item.edgeLabel,
      labelX: (parentAnchor.x + targetX) / 2,
      labelY: (parentAnchor.y + nodeCenterY) / 2 - 6,
      tone: measurement.item.edgeTone ?? "neutral",
    });
  }

  if (!measurement.children.length) return;
  const childrenTotalHeight = sumBranchHeightsPx(measurement.children, config.verticalGapPx);
  let cursorY = topY + (measurement.subtreeHeightPx - childrenTotalHeight) / 2;
  const childAnchorX = side === "left" ? originX : originX + config.nodeWidthPx;
  const nextX =
    side === "left"
      ? originX - config.nodeWidthPx - config.horizontalGapPx
      : originX + config.nodeWidthPx + config.horizontalGapPx;

  for (const child of measurement.children) {
    placeSubtree(
      {
        measurement: child,
        side,
        depth: depth + 1,
        originX: nextX,
        topY: cursorY,
        parentAnchor: { id: measurement.item.id, x: childAnchorX, y: nodeCenterY },
      },
      collector,
    );
    cursorY += child.subtreeHeightPx + config.verticalGapPx;
  }
}

export function computeTreeProjectionLayout(
  root: TreeProjectionItem,
  options: TreeLayoutOptions = {},
): TreeLayoutGeometry {
  const config = resolveLayoutConfig(options);
  const measurement = measureSubtree(root, config);
  const collector: PlacementCollector = { config, nodes: [], edges: [] };
  placeSubtree({ measurement, side: "right", depth: 0, originX: 0, topY: 0 }, collector);
  return normalizeGeometry(collector.nodes, collector.edges, config.paddingPx);
}

interface SidePlacementOptions {
  readonly branches: readonly SubtreeMeasurement[];
  readonly side: "left" | "right";
  readonly totalHeight: number;
  readonly centerId: string;
  readonly centerMidY: number;
}

function placeSideBranches(sideOptions: SidePlacementOptions, collector: PlacementCollector) {
  const { config } = collector;
  const sideHeight = sumBranchHeightsPx(sideOptions.branches, config.verticalGapPx);
  let cursorY = (sideOptions.totalHeight - sideHeight) / 2;
  const originX =
    sideOptions.side === "left"
      ? -(config.nodeWidthPx + config.horizontalGapPx)
      : config.nodeWidthPx + config.horizontalGapPx;
  const anchorX = sideOptions.side === "left" ? 0 : config.nodeWidthPx;

  for (const branch of sideOptions.branches) {
    placeSubtree(
      {
        measurement: branch,
        side: sideOptions.side,
        depth: 1,
        originX,
        topY: cursorY,
        parentAnchor: { id: sideOptions.centerId, x: anchorX, y: sideOptions.centerMidY },
      },
      collector,
    );
    cursorY += branch.subtreeHeightPx + config.verticalGapPx;
  }
}

export function computeBidirectionalTreeLayout(
  center: TreeProjectionCenter,
  leftBranches: readonly TreeProjectionItem[],
  rightBranches: readonly TreeProjectionItem[],
  options: TreeLayoutOptions = {},
): TreeLayoutGeometry {
  const config = resolveLayoutConfig(options);
  const centerItem: TreeProjectionItem = { ...center, children: [...leftBranches, ...rightBranches] };
  const centerHeightPx = estimateNodeHeightPx(centerItem, config.nodeHeightPx);
  const leftMeasured = leftBranches.map((branch) => measureSubtree(branch, config));
  const rightMeasured = rightBranches.map((branch) => measureSubtree(branch, config));
  const totalHeight = Math.max(
    centerHeightPx,
    sumBranchHeightsPx(leftMeasured, config.verticalGapPx),
    sumBranchHeightsPx(rightMeasured, config.verticalGapPx),
  );
  const centerY = (totalHeight - centerHeightPx) / 2;
  const centerMidY = centerY + centerHeightPx / 2;
  const collector: PlacementCollector = {
    config,
    nodes: [
      {
        id: centerItem.id,
        item: centerItem,
        side: "center",
        depth: 0,
        xPx: 0,
        yPx: centerY,
        widthPx: config.nodeWidthPx,
        heightPx: centerHeightPx,
        hasChildren: leftBranches.length + rightBranches.length > 0,
        collapsed: false,
        hiddenDescendantCount: 0,
      },
    ],
    edges: [],
  };

  placeSideBranches(
    { branches: leftMeasured, side: "left", totalHeight, centerId: centerItem.id, centerMidY },
    collector,
  );
  placeSideBranches(
    { branches: rightMeasured, side: "right", totalHeight, centerId: centerItem.id, centerMidY },
    collector,
  );
  return normalizeGeometry(collector.nodes, collector.edges, config.paddingPx);
}
