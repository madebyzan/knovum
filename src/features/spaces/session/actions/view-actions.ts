import { findSemanticRelationPath, relationNeighborhood } from "../../model/knowledge/relation-graph";
import { applySceneProjection, buildSceneViewProjection } from "../../model/scenes/scene-view-projection";
import { createStructureIndex } from "../../model/structure/structure-index";
import { contentNodeIdsWithin } from "../../model/structure/structure-queries";
import type { SpacePlacement } from "../canvas/navigation-requests";
import type { SpaceState } from "../session-state";
import { clearSceneProjection } from "../space-view-session";

export function createSpaceViewActions(state: SpaceState, placement: SpacePlacement) {
  function focusSection(sectionId: string) {
    state.activeSceneId.value = undefined;
    state.canvasFocusIds.value = contentNodeIdsWithin(
      [sectionId],
      createStructureIndex(state.editSnapshot.value.structure),
    );
  }

  function focusNeighborhood(nodeId: string, depth = 1) {
    state.activeSceneId.value = undefined;
    const ids = relationNeighborhood(state.relations.value, [nodeId], depth);
    state.canvasFocusIds.value = [...ids];
  }

  function focusRelationPath(sourceId: string, targetId: string) {
    const path = findSemanticRelationPath(state.relations.value, sourceId, targetId);
    if (!path.length) return false;
    state.activeSceneId.value = undefined;
    const ids = new Set(path);
    state.canvasFocusIds.value = [...ids];
    return true;
  }

  async function openSceneView(sceneId: string) {
    const scene = state.scenes.value.find((candidate) => candidate.id === sceneId);
    if (!scene) return;
    applySceneProjection(
      state,
      buildSceneViewProjection(scene, {
        nodes: state.nodes.value,
        relations: state.relations.value,
        editSnapshot: state.editSnapshot.value,
      }),
    );
    placement.requestViewport({ x: scene.viewportX, y: scene.viewportY, zoom: scene.viewportZoom });
    placement.announceScene(scene, "opened");
  }

  return {
    focusSection,
    focusNeighborhood,
    focusRelationPath,
    clearCanvasFocus: () => clearSceneProjection(state),
    openSceneView,
  };
}
