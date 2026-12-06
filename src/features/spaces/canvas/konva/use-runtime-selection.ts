import { computed } from "vue";

import { createStructureIndex } from "../../model/structure/structure-index";
import type { CanvasSurfaceProps } from "../core/contracts/canvas-surface";
import { useRevealedLineage } from "./scene/use-revealed-lineage";
import { projectSelectionTransformPolicy } from "./selection/selection-transform-policy";
import { useCanvasSelection } from "./selection/use-canvas-selection";
import type { useCanvasSceneProjections } from "./use-canvas-scene-projections";

export function useRuntimeSelection(
  props: CanvasSurfaceProps,
  projections: ReturnType<typeof useCanvasSceneProjections>,
) {
  const selection = useCanvasSelection({
    structureIndex: computed(() => createStructureIndex(props.sceneInput.editSnapshot.structure)),
    availableStructureNodeIds: computed(
      () => new Set(props.sceneInput.editSnapshot.structure.map(({ id }) => id)),
    ),
    layouts: computed(() => projections.scene.value.nodes.map(({ layout }) => layout)),
    relationBoundsById: projections.relationBoundsById,
    structureBoundsById: projections.structureBoundsById,
    sectionBounds: computed(
      () =>
        new Map(
          projections.structureScene.value.sections.map(({ section, bounds }) => [
            section.id,
            {
              x: bounds.left,
              y: bounds.top,
              width: bounds.right - bounds.left,
              height: bounds.bottom - bounds.top,
            },
          ]),
        ),
    ),
    changed: props.events.onSelectionChange,
    onEmptyStageCommit: props.events.onClearGroupScope,
    structureSelectionForNode: projections.structureSelectionForNode,
  });
  const transformPolicy = computed(() =>
    projectSelectionTransformPolicy(projections.scene.value.nodes, selection.nodeIds.value),
  );
  const canTransformGroups = computed(
    () =>
      !props.sceneInput.editSnapshot.structure.some(
        ({ id, kind }) => kind === "section" && selection.structureNodeIds.value.has(id),
      ),
  );
  // The lineage relations the selection or focused subgraph explains.
  const lineage = useRevealedLineage({
    relations: () => props.sceneInput.relations,
    focusNodeIds: () => props.focusNodeIds,
    nodeIds: selection.nodeIds,
    structureNodeIds: selection.structureNodeIds,
    structureIndex: projections.structureIndex,
  });
  return { selection, transformPolicy, canTransformGroups, lineage };
}
