import { ancestorsOf, type StructureIndex } from "../../../model/structure/structure-index";
import type { CanvasSceneRelation } from "./canvas-scene";

export const CANVAS_FOCUS_DIMMED_NODE_OPACITY = 0.24;
export const CANVAS_FOCUS_DIMMED_SECTION_OPACITY = 0.28;
const FOCUS_PARTIAL_RELATION_OPACITY = 0.35;
const FOCUS_UNRELATED_RELATION_OPACITY = 0.16;

/** Opacity for one canvas node under the active focus set (1 when focus mode is inactive). */
export function canvasFocusNodeOpacity(
  nodeId: string,
  focusNodeIds: ReadonlySet<string>,
  highlightedNodeIds: ReadonlySet<string>,
): number {
  if (focusNodeIds.size === 0) return 1;
  return focusNodeIds.has(nodeId) || highlightedNodeIds.has(nodeId) ? 1 : CANVAS_FOCUS_DIMMED_NODE_OPACITY;
}

/** Sections that stay bright in focus mode because they are selected or contain a lit node. */
export function canvasFocusLitSectionIds(
  focusNodeIds: ReadonlySet<string>,
  highlightedNodeIds: ReadonlySet<string>,
  selectedStructureIds: ReadonlySet<string>,
  structureIndex: StructureIndex,
): ReadonlySet<string> {
  if (focusNodeIds.size === 0) return new Set();
  const lit = new Set<string>();
  for (const id of selectedStructureIds) {
    if (structureIndex.structureById.get(id)?.kind === "section") lit.add(id);
  }
  const addAncestors = (nodeId: string) => {
    const structureId = structureIndex.structureNodeIdByNodeId.get(nodeId);
    if (!structureId) return;
    for (const ancestor of ancestorsOf(structureId, structureIndex)) {
      if (ancestor.kind === "section") lit.add(ancestor.id);
    }
  };
  for (const id of focusNodeIds) addAncestors(id);
  for (const id of highlightedNodeIds) addAncestors(id);
  return lit;
}

/** Opacity for one section under the active focus set (1 when focus mode is inactive). */
export function canvasFocusSectionOpacity(
  sectionId: string,
  focusState: "focused" | "idle",
  litSectionIds: ReadonlySet<string>,
): number {
  if (focusState === "idle") return 1;
  return litSectionIds.has(sectionId) ? 1 : CANVAS_FOCUS_DIMMED_SECTION_OPACITY;
}

/** Opacity for one relation line under the active focus set (1 when focus mode is inactive). */
export function canvasFocusRelationOpacity(
  relation: Pick<CanvasSceneRelation, "relations">,
  options: {
    readonly focusNodeIds: ReadonlySet<string>;
    readonly highlightedNodeIds: ReadonlySet<string>;
    readonly selected: boolean;
  },
): number {
  const { focusNodeIds, highlightedNodeIds, selected } = options;
  if (focusNodeIds.size === 0 || selected) return 1;
  const isLit = (nodeId: string) => focusNodeIds.has(nodeId) || highlightedNodeIds.has(nodeId);
  let touchesHighlighted = false;
  for (const edge of relation.relations) {
    const sourceLit = isLit(edge.sourceId);
    const targetLit = isLit(edge.targetId);
    if (sourceLit && targetLit) return 1;
    if (sourceLit || targetLit) touchesHighlighted = true;
  }
  if (!touchesHighlighted) return FOCUS_UNRELATED_RELATION_OPACITY;
  return focusNodeIds.size === 1 ? 1 : FOCUS_PARTIAL_RELATION_OPACITY;
}
