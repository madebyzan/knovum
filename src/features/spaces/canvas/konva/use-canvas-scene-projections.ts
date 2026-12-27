import { computed, toValue, type MaybeRefOrGetter } from "vue";

import type { SpaceEditSnapshot } from "../../model/structure/schema/edit-snapshot";
import { SECTION_HEADER_HEIGHT } from "../../model/structure/section-dimensions";
import { ancestorsOf, createStructureIndex } from "../../model/structure/structure-index";
import { isStructureNodeEffectivelyLocked } from "../../model/structure/structure-queries";
import type { WorldBounds } from "../../model/structure/world-bounds";
import type { CanvasSurfaceProps } from "../core/contracts/canvas-surface";
import { projectStructureCanvasDocument } from "../core/document/structure-canvas-document";
import { projectStructureScene } from "../core/document/structure-scene-projection";
import type { CanvasDocumentV1 } from "../core/schema/document";
import { derivedOutputCounts } from "./scene/relation-lineage";
import { createCanvasScenePreviewIndex } from "./scene/scene-preview";
import { projectCanvasScene } from "./scene/scene-projection";

export function useCanvasSceneProjections(
  props: CanvasSurfaceProps,
  document: MaybeRefOrGetter<CanvasDocumentV1>,
  temporarilyExpandedSectionId: MaybeRefOrGetter<string | undefined>,
  previewSnapshot: MaybeRefOrGetter<SpaceEditSnapshot | undefined>,
) {
  const snapshot = computed(() => toValue(previewSnapshot) ?? props.sceneInput.editSnapshot);
  const structure = computed(() => snapshot.value.structure);
  const nodes = computed(() => props.sceneInput.nodes);
  const structureIndex = computed(() => createStructureIndex(structure.value));
  const lockedNodeIds = computed(() => {
    const index = structureIndex.value;
    return new Set(
      nodes.value.flatMap(({ id }) => {
        const structureNodeId = index.structureNodeIdByNodeId.get(id);
        if (!structureNodeId) return [];
        return isStructureNodeEffectivelyLocked(structureNodeId, index) ? [id] : [];
      }),
    );
  });
  const structureScene = computed(() => {
    const expandedSectionId = toValue(temporarilyExpandedSectionId);
    return projectStructureScene({
      snapshot: snapshot.value,
      nodes: props.sceneInput.nodes,
      relations: props.sceneInput.relations,
      temporarilyExpandedSectionIds: expandedSectionId ? new Set([expandedSectionId]) : new Set(),
    });
  });
  const scene = computed(() => {
    const currentDocument = toValue(document);
    return projectCanvasScene({
      document: toValue(previewSnapshot)
        ? projectStructureCanvasDocument(snapshot.value, currentDocument.viewport)
        : currentDocument,
      nodes: props.sceneInput.nodes,
      relations: props.sceneInput.relations,
      lockedNodeIds: lockedNodeIds.value,
      structure: structureScene.value,
    });
  });
  const relationBoundsById = computed(
    () =>
      new Map(
        scene.value.relations.flatMap(({ midpoint, relations }) =>
          relations.map(({ id }) => [id, { x: midpoint.x, y: midpoint.y, width: 0, height: 0 }] as const),
        ),
      ),
  );
  const structureBoundsById = computed(() => {
    const expandedSectionId = toValue(temporarilyExpandedSectionId);
    return new Map([
      ...structureScene.value.content.map(
        ({ bounds, structureNode }) => [structureNode.id, canvasBounds(bounds)] as const,
      ),
      ...structureScene.value.groups.map(({ bounds, group }) => [group.id, canvasBounds(bounds)] as const),
      ...structureScene.value.sections.map(
        ({ bounds, section, layout }) =>
          [
            section.id,
            canvasBounds(
              layout.collapsed && expandedSectionId !== section.id
                ? { ...bounds, bottom: bounds.top + SECTION_HEADER_HEIGHT }
                : bounds,
            ),
          ] as const,
      ),
    ]);
  });
  const groupScopeTitles = computed(() => {
    const index = structureIndex.value;
    return props.groupScopePath.map((structureNodeId) => {
      const group = index.structureById.get(structureNodeId);
      if (group?.kind !== "group") throw new Error(`Group scope is unavailable: ${structureNodeId}`);
      return group.title;
    });
  });
  function structureSelectionForNode(nodeId: string) {
    const index = structureIndex.value;
    const structureNodeId = index.structureNodeIdByNodeId.get(nodeId);
    if (!structureNodeId) throw new Error(`Content structure is unavailable: ${nodeId}`);
    const ancestors = ancestorsOf(structureNodeId, index);
    const scopeId = props.groupScopePath.at(-1);
    const scopeIndex = scopeId ? ancestors.findIndex(({ id }) => id === scopeId) : -1;
    return ancestors.slice(scopeIndex + 1).find(({ kind }) => kind === "group")?.id;
  }
  const derivedOutputCountByNodeId = computed(() => derivedOutputCounts(props.sceneInput.relations));
  const domRequiredIds = computed<ReadonlySet<string>>(() => {
    const ids = new Set<string>();
    for (const [nodeId, count] of derivedOutputCountByNodeId.value) {
      if (count > 0) ids.add(nodeId);
    }
    for (const [nodeId, count] of props.sceneInput.sourceUpdateCounts) {
      if (count > 0) ids.add(nodeId);
    }
    if (props.sceneInput.liveOverlayNodeIds) {
      for (const nodeId of props.sceneInput.liveOverlayNodeIds) ids.add(nodeId);
    }
    return ids;
  });
  return {
    domRequiredIds,
    derivedOutputCountByNodeId,
    previewIndex: computed(() => createCanvasScenePreviewIndex(scene.value)),
    groupScopeTitles,
    lockedNodeIds,
    relationBoundsById,
    scene,
    structureBoundsById,
    structureIndex,
    structureScene,
    structureSelectionForNode,
  };
}

function canvasBounds(bounds: WorldBounds) {
  return {
    x: bounds.left,
    y: bounds.top,
    width: bounds.right - bounds.left,
    height: bounds.bottom - bounds.top,
  };
}
