export type MindMapLayoutMode = "mind-map" | "logic-tree";
export type MindMapBranchSide = "center" | "left" | "right";
export type MindMapDropPosition = "before" | "inside" | "after";
export type MindMapBranchColorIndex = 0 | 1 | 2 | 3 | 4 | 5;

export const MIND_MAP_ROOT_ID = "__root__";
export const MIND_MAP_BRANCH_COLOR_COUNT = 6;

export interface MindMapBranch {
  readonly id: string;
  readonly title: string;
  readonly level: number;
  readonly body: string;
  readonly bodyExcerpt: string;
  readonly headingIndex: number;
  readonly citationIndices: readonly number[];
  readonly staleCitationCount: number;
  readonly hasUncitedProse: boolean;
  readonly children: readonly MindMapBranch[];
}

export interface MindMapDocument {
  readonly title: string;
  readonly preamble: string;
  readonly branches: readonly MindMapBranch[];
}

export interface MindMapLayoutNode {
  readonly id: string;
  readonly parentId?: string | undefined;
  readonly title: string;
  readonly branch?: MindMapBranch | undefined;
  readonly side: MindMapBranchSide;
  readonly depth: number;
  readonly colorIndex: MindMapBranchColorIndex;
  readonly xPx: number;
  readonly yPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly hasChildren: boolean;
  readonly collapsed: boolean;
  readonly hiddenDescendantCount: number;
}

export interface MindMapLayoutEdge {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly depth: number;
  readonly colorIndex: MindMapBranchColorIndex;
  readonly path: string;
}

export interface MindMapLayoutBounds {
  readonly minXPx: number;
  readonly minYPx: number;
  readonly maxXPx: number;
  readonly maxYPx: number;
}

export interface MindMapLayoutGeometry {
  readonly nodes: readonly MindMapLayoutNode[];
  readonly edges: readonly MindMapLayoutEdge[];
  readonly widthPx: number;
  readonly heightPx: number;
  readonly bounds: MindMapLayoutBounds;
}
