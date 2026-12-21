import type { MindMapBranchColorIndex } from "../../../model/mind-map/mind-map-document";

const BRANCH_COLOR_TOKENS: Record<MindMapBranchColorIndex, string> = {
  0: "var(--color-content-blue)",
  1: "var(--color-content-teal)",
  2: "var(--color-content-amber)",
  3: "var(--color-content-purple)",
  4: "var(--color-content-pink)",
  5: "var(--color-content-green)",
};

export function mindMapBranchColor(index: MindMapBranchColorIndex): string {
  return BRANCH_COLOR_TOKENS[index];
}
