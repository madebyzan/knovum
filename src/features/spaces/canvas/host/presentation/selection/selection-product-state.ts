import { isSpaceSemanticNode } from "../../../../model/knowledge/semantic-node";
import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import type { SpaceEditSnapshot } from "../../../../model/structure/schema/edit-snapshot";
import type { StructureLayout, StructureNode } from "../../../../model/structure/schema/structure";
import {
  ancestorsOf,
  createStructureIndex,
  type StructureIndex,
} from "../../../../model/structure/structure-index";
import {
  contentNodeIdsWithin,
  isStructureNodeEffectivelyLocked,
} from "../../../../model/structure/structure-queries";
import { isSpaceNodeOpenable } from "../../../../session/canvas/selection-actions";
import {
  arrangementAvailability,
  dissolveGroupAvailability,
  groupAvailability,
  type StructureArrangementAvailability,
} from "../../../../structure/action-availability";
import { currentSelectionRoots } from "../../../core/selection/selection-roots";

export interface CanvasSelectionProductState {
  allLocked: boolean;
  arrangement: StructureArrangementAvailability;
  askScope: "selection";
  canConnect: boolean;
  canAsk: boolean;
  canCreateGroup: boolean;
  canCreateSection: boolean;
  canDissolveGroup: boolean;
  canFitSection: boolean;
  canEditSection: boolean;
  canToggleLock: boolean;
  canOpen: boolean;
  hasSectionMembership: boolean;
  content: SpaceCanvasNode[];
  structureNodeIds: string[];
  section: SelectedSection | null;
}

type SectionLayout = Extract<StructureLayout, { kind: "section" }>;

export interface SelectedSection {
  id: string;
  collapsed: boolean;
  autoLayout: boolean;
  aspectLocked: boolean;
  appearance: NonNullable<SectionLayout["appearance"]>;
  frame: { x: number; y: number; width: number; height: number };
}

interface CanvasSelectionProductInput {
  nodes: readonly SpaceCanvasNode[];
  selectedIds: readonly string[];
  selectedStructureNodeIds: readonly string[];
  snapshot: SpaceEditSnapshot;
}

export function selectedContentNodes(
  nodes: readonly SpaceCanvasNode[],
  selectedIds: readonly string[],
  selectedStructureNodeIds: readonly string[],
  snapshot: SpaceEditSnapshot,
): SpaceCanvasNode[] {
  const selected = new Set(selectedIds);
  const explicitIds = nodes.filter((node) => selected.has(node.id)).map(({ id }) => id);
  const index = createStructureIndex(snapshot.structure);
  const rootIds = currentSelectionRoots(explicitIds, selectedStructureNodeIds, index).map(({ id }) => id);
  const memberIds = new Set(contentNodeIdsWithin(rootIds, index));
  return nodes.filter(({ id }) => memberIds.has(id));
}

export function canvasSelectionProductState({
  nodes,
  selectedIds,
  selectedStructureNodeIds,
  snapshot,
}: CanvasSelectionProductInput): CanvasSelectionProductState {
  const selected = new Set(selectedIds);
  const explicitlySelectedContent = nodes.filter((node) => selected.has(node.id));
  const index = createStructureIndex(snapshot.structure);
  const structureNodeIds = currentSelectionRoots(
    explicitlySelectedContent.map(({ id }) => id),
    selectedStructureNodeIds,
    index,
  ).map(({ id }) => id);
  const selectedNodeIds = new Set(contentNodeIdsWithin(structureNodeIds, index));
  const content = nodes.filter(({ id }) => selectedNodeIds.has(id));
  const explicitlySelectedSemantic = explicitlySelectedContent.filter(isSpaceSemanticNode);
  const roots = structureNodeIds.map((id) => index.structureById.get(id)!);
  const parentId = roots[0]?.parentId;
  const parent = parentId ? index.structureById.get(parentId) : undefined;
  const section = roots.length === 1 && roots[0]?.kind === "section" ? roots[0] : undefined;
  const sectionLayout = section
    ? snapshot.layouts.find((layout) => layout.structureNodeId === section.id && layout.kind === "section")
    : undefined;
  const hasLockedRoot = structureNodeIds.some((id) => isStructureNodeEffectivelyLocked(id, index));
  const capabilities = selectionCapabilities({
    explicitlySelectedContent,
    explicitlySelectedSemanticCount: explicitlySelectedSemantic.length,
    hasLockedRoot,
    index,
    parent,
    parentId,
    roots,
    snapshot,
    structureNodeIds,
  });
  return {
    allLocked:
      structureNodeIds.length > 0 && structureNodeIds.every((id) => index.structureById.get(id)?.locked),
    askScope: "selection",
    canAsk: content.some(isSpaceSemanticNode),
    ...capabilities,
    hasSectionMembership: structureNodeIds.some((id) =>
      ancestorsOf(id, index).some((ancestor) => ancestor.kind === "section"),
    ),
    content,
    ...sectionCapabilities(section, hasLockedRoot, content.length),
    structureNodeIds,
    section: selectedSectionState(section, sectionLayout),
  };
}

function selectedSectionState(
  section: StructureNode | undefined,
  layout: SpaceEditSnapshot["layouts"][number] | undefined,
): SelectedSection | null {
  return section?.kind === "section" && layout?.kind === "section"
    ? {
        id: section.id,
        collapsed: layout.collapsed,
        autoLayout: layout.autoLayout ?? false,
        aspectLocked: layout.aspectLocked ?? false,
        appearance: layout.appearance ?? {},
        frame: { ...layout.position, ...layout.size },
      }
    : null;
}

interface SelectionCapabilityContext {
  explicitlySelectedContent: readonly SpaceCanvasNode[];
  explicitlySelectedSemanticCount: number;
  hasLockedRoot: boolean;
  index: StructureIndex;
  parent: StructureNode | undefined;
  parentId: string | null | undefined;
  roots: readonly StructureNode[];
  snapshot: SpaceEditSnapshot;
  structureNodeIds: readonly string[];
}

function selectionCapabilities(context: SelectionCapabilityContext) {
  const singleContent = context.roots.length === 1 && context.roots[0]?.kind === "content";
  const singleExplicitContent =
    context.explicitlySelectedContent.length === 1 ? context.explicitlySelectedContent[0] : undefined;
  return {
    arrangement: arrangementAvailability(context.snapshot, context.structureNodeIds),
    canConnect:
      context.roots.length === 2 &&
      context.roots.every(({ kind }) => kind === "content") &&
      context.explicitlySelectedSemanticCount === 2,
    canCreateGroup: groupAvailability(context.snapshot, context.structureNodeIds).enabled,
    canDissolveGroup: dissolveGroupAvailability(context.snapshot, context.structureNodeIds).enabled,
    canToggleLock: context.structureNodeIds.every(
      (id) => !ancestorsOf(id, context.index).some(({ locked }) => locked),
    ),
    canCreateSection: canCreateSection(context),
    canOpen: Boolean(singleContent && singleExplicitContent && isSpaceNodeOpenable(singleExplicitContent)),
  };
}

function canCreateSection(context: SelectionCapabilityContext) {
  return (
    context.roots.length > 0 &&
    !context.hasLockedRoot &&
    context.roots.every((node) => node.kind !== "section" && node.parentId === context.parentId) &&
    (context.parentId === null || context.parent?.kind === "section")
  );
}

function sectionCapabilities(section: StructureNode | undefined, locked: boolean, contentCount: number) {
  const editable = Boolean(section) && !locked;
  return { canFitSection: editable && contentCount > 0, canEditSection: editable };
}
