import {
  MIND_MAP_BRANCH_COLOR_COUNT,
  MIND_MAP_ROOT_ID,
  type MindMapBranchColorIndex,
  type MindMapDocument,
  type MindMapLayoutEdge,
  type MindMapLayoutGeometry,
  type MindMapLayoutMode,
  type MindMapLayoutNode,
} from "./mind-map-document";
import {
  connectorBezierPath,
  horizontalGapForDepth,
  measureBranchSubtree,
  measureNodeBox,
  PRIMARY_VERTICAL_GAP_PX,
  ROOT_HORIZONTAL_GAP_PX,
  sumSubtreeHeightsPx,
  verticalGapForDepth,
  type MeasuredSubtree,
} from "./mind-map-geometry";

interface LayoutPlacementState {
  readonly nodes: MindMapLayoutNode[];
  readonly edges: MindMapLayoutEdge[];
}

interface BranchPlacementInput {
  readonly measured: MeasuredSubtree;
  readonly side: "left" | "right";
  readonly originXPx: number;
  readonly topYPx: number;
  readonly parentAnchor: { readonly id: string; readonly x: number; readonly y: number };
}

const CANVAS_PADDING_PX = 72;

function placeMeasuredBranch(input: BranchPlacementInput, state: LayoutPlacementState) {
  const { measured, side, originXPx, topYPx, parentAnchor } = input;
  const nodeYPx = topYPx + (measured.subtreeHeightPx - measured.heightPx) / 2;
  const nodeXPx = side === "left" ? originXPx - measured.widthPx : originXPx;
  const centerYPx = nodeYPx + measured.heightPx / 2;

  state.nodes.push({
    id: measured.branch.id,
    parentId: parentAnchor.id,
    title: measured.branch.title,
    branch: measured.branch,
    side,
    depth: measured.depth,
    colorIndex: measured.colorIndex,
    xPx: nodeXPx,
    yPx: nodeYPx,
    widthPx: measured.widthPx,
    heightPx: measured.heightPx,
    hasChildren: measured.branch.children.length > 0,
    collapsed: measured.collapsed,
    hiddenDescendantCount: measured.hiddenDescendantCount,
  });

  const targetAnchorX = side === "left" ? nodeXPx + measured.widthPx : nodeXPx;
  state.edges.push({
    id: `${parentAnchor.id}->${measured.branch.id}`,
    sourceId: parentAnchor.id,
    targetId: measured.branch.id,
    depth: measured.depth,
    colorIndex: measured.colorIndex,
    path: connectorBezierPath(parentAnchor, { x: targetAnchorX, y: centerYPx }),
  });

  if (!measured.children.length) return;
  const gapPx = verticalGapForDepth(measured.depth);
  const childrenHeightPx = sumSubtreeHeightsPx(measured.children, gapPx);
  let cursorYPx = topYPx + (measured.subtreeHeightPx - childrenHeightPx) / 2;
  const outAnchorX = side === "left" ? nodeXPx : nodeXPx + measured.widthPx;
  const nextOriginX =
    side === "left"
      ? outAnchorX - horizontalGapForDepth(measured.depth)
      : outAnchorX + horizontalGapForDepth(measured.depth);

  for (const child of measured.children) {
    placeMeasuredBranch(
      {
        measured: child,
        side,
        originXPx: nextOriginX,
        topYPx: cursorYPx,
        parentAnchor: { id: measured.branch.id, x: outAnchorX, y: centerYPx },
      },
      state,
    );
    cursorYPx += child.subtreeHeightPx + gapPx;
  }
}

function partitionBalancedSides(branches: readonly MeasuredSubtree[]): {
  readonly right: readonly MeasuredSubtree[];
  readonly left: readonly MeasuredSubtree[];
} {
  if (branches.length <= 1) return { right: branches, left: [] };
  const right: MeasuredSubtree[] = [];
  const left: MeasuredSubtree[] = [];
  let rightHeight = 0;
  let leftHeight = 0;

  for (const branch of branches) {
    if (rightHeight <= leftHeight) {
      right.push(branch);
      rightHeight += branch.subtreeHeightPx + PRIMARY_VERTICAL_GAP_PX;
    } else {
      left.push(branch);
      leftHeight += branch.subtreeHeightPx + PRIMARY_VERTICAL_GAP_PX;
    }
  }
  return { right, left };
}

function normalizeMindMapGeometry(state: LayoutPlacementState): MindMapLayoutGeometry {
  let minXPx = Infinity;
  let minYPx = Infinity;
  let maxXPx = -Infinity;
  let maxYPx = -Infinity;
  for (const node of state.nodes) {
    minXPx = Math.min(minXPx, node.xPx);
    minYPx = Math.min(minYPx, node.yPx);
    maxXPx = Math.max(maxXPx, node.xPx + node.widthPx);
    maxYPx = Math.max(maxYPx, node.yPx + node.heightPx);
  }

  const offsetXPx = CANVAS_PADDING_PX - minXPx;
  const offsetYPx = CANVAS_PADDING_PX - minYPx;
  const nodes = state.nodes.map((node) => ({
    ...node,
    xPx: Math.round(node.xPx + offsetXPx),
    yPx: Math.round(node.yPx + offsetYPx),
  }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = state.edges.map((edge) => {
    const source = byId.get(edge.sourceId);
    const target = byId.get(edge.targetId);
    if (!source || !target) return edge;
    const sourceX = target.side === "left" ? source.xPx : source.xPx + source.widthPx;
    const targetX = target.side === "left" ? target.xPx + target.widthPx : target.xPx;
    return {
      ...edge,
      path: connectorBezierPath(
        { x: sourceX, y: source.yPx + source.heightPx / 2 },
        { x: targetX, y: target.yPx + target.heightPx / 2 },
      ),
    };
  });

  const widthPx = Math.round(maxXPx - minXPx + CANVAS_PADDING_PX * 2);
  const heightPx = Math.round(maxYPx - minYPx + CANVAS_PADDING_PX * 2);
  return {
    nodes,
    edges,
    widthPx,
    heightPx,
    bounds: {
      minXPx: CANVAS_PADDING_PX,
      minYPx: CANVAS_PADDING_PX,
      maxXPx: widthPx - CANVAS_PADDING_PX,
      maxYPx: heightPx - CANVAS_PADDING_PX,
    },
  };
}

export function computeMindMapLayout(
  doc: MindMapDocument,
  options: {
    readonly mode: MindMapLayoutMode;
    readonly collapsedIds?: ReadonlySet<string> | undefined;
  },
): MindMapLayoutGeometry {
  const collapsedIds = options.collapsedIds ?? new Set<string>();
  const rootBox = measureNodeBox(doc.title, 0, false);
  const measuredRoots = doc.branches.map((branch, index) =>
    measureBranchSubtree(
      branch,
      1,
      (index % MIND_MAP_BRANCH_COLOR_COUNT) as MindMapBranchColorIndex,
      collapsedIds,
    ),
  );

  const { right, left } =
    options.mode === "mind-map"
      ? partitionBalancedSides(measuredRoots)
      : { right: measuredRoots, left: [] as readonly MeasuredSubtree[] };

  const rightHeightPx = sumSubtreeHeightsPx(right, PRIMARY_VERTICAL_GAP_PX);
  const leftHeightPx = sumSubtreeHeightsPx(left, PRIMARY_VERTICAL_GAP_PX);
  const totalHeightPx = Math.max(rootBox.heightPx, rightHeightPx, leftHeightPx);
  const rootYPx = (totalHeightPx - rootBox.heightPx) / 2;
  const rootMidYPx = rootYPx + rootBox.heightPx / 2;

  const state: LayoutPlacementState = {
    nodes: [
      {
        id: MIND_MAP_ROOT_ID,
        title: doc.title,
        side: "center",
        depth: 0,
        colorIndex: 0,
        xPx: 0,
        yPx: rootYPx,
        widthPx: rootBox.widthPx,
        heightPx: rootBox.heightPx,
        hasChildren: doc.branches.length > 0,
        collapsed: false,
        hiddenDescendantCount: 0,
      },
    ],
    edges: [],
  };

  let rightCursorY = (totalHeightPx - rightHeightPx) / 2;
  for (const branch of right) {
    placeMeasuredBranch(
      {
        measured: branch,
        side: "right",
        originXPx: rootBox.widthPx + ROOT_HORIZONTAL_GAP_PX,
        topYPx: rightCursorY,
        parentAnchor: { id: MIND_MAP_ROOT_ID, x: rootBox.widthPx, y: rootMidYPx },
      },
      state,
    );
    rightCursorY += branch.subtreeHeightPx + PRIMARY_VERTICAL_GAP_PX;
  }

  let leftCursorY = (totalHeightPx - leftHeightPx) / 2;
  for (const branch of left) {
    placeMeasuredBranch(
      {
        measured: branch,
        side: "left",
        originXPx: -ROOT_HORIZONTAL_GAP_PX,
        topYPx: leftCursorY,
        parentAnchor: { id: MIND_MAP_ROOT_ID, x: 0, y: rootMidYPx },
      },
      state,
    );
    leftCursorY += branch.subtreeHeightPx + PRIMARY_VERTICAL_GAP_PX;
  }

  return normalizeMindMapGeometry(state);
}
