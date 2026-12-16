import { computed } from "vue";

import type { CanvasConnectorDraft } from "../interaction/connector-gesture-controller";
import type { CanvasScene, CanvasSceneNode } from "../scene/canvas-scene";

interface CanvasSceneLayerProjectionInput {
  connectorDraft: CanvasConnectorDraft | undefined;
  scene: CanvasScene;
  selectedNodeIds: ReadonlySet<string>;
  visibleNodeIds: ReadonlySet<string>;
  visibleRelationIds: ReadonlySet<string>;
}

export function useCanvasSceneLayerProjection(props: CanvasSceneLayerProjectionInput) {
  const relationsByKey = computed(
    () => new Map(props.scene.relations.map((relation, order) => [relation.key, { relation, order }])),
  );
  const canonicalVisibleRelations = computed(() =>
    [...props.visibleRelationIds]
      .flatMap((key) => {
        const indexed = relationsByKey.value.get(key);
        return indexed ? [indexed] : [];
      })
      .toSorted((left, right) => left.order - right.order)
      .map(({ relation }) => relation),
  );
  const selectedNodes = computed(() => sceneNodesInPaintOrder(props.scene, props.selectedNodeIds));
  const selectedFrames = computed(() => selectedNodes.value.map(({ layout }) => layout.frame));
  return {
    visibleRelations: canonicalVisibleRelations,
    // Mount a Konva proxy shape ONLY for single selection (required for Konva.Transformer resize
    // handles). Multi-selection (e.g. marquee or Select All) uses a single union bounding-box rect
    // and RBush spatial hit-testing + pointer drag, keeping Konva proxy count strictly O(1).
    selectedProxyNodes: computed(() => (props.selectedNodeIds.size === 1 ? selectedNodes.value : [])),
    connectorNode: computed(() => {
      if (props.selectedNodeIds.size !== 1) return undefined;
      return selectedNodes.value.find(({ interaction }) => interaction.connectable);
    }),
    connectorTargetNode: computed(() =>
      props.connectorDraft?.target
        ? props.scene.nodesById.get(props.connectorDraft.target.nodeId)
        : undefined,
    ),
    resizeSnapFrames: computed(() => {
      // Multi-selection cannot resize (resizeMode: "fixed"), so skip scanning scene nodes.
      // Scope resize snap targets to visible peers so off-screen cards never cause ghost snaps.
      if (props.selectedNodeIds.size !== 1) return [];
      const frames = [];
      for (const id of props.visibleNodeIds) {
        if (props.selectedNodeIds.has(id)) continue;
        const sceneNode = props.scene.nodesById.get(id);
        if (sceneNode) frames.push(sceneNode.layout.frame);
      }
      return frames;
    }),
    selectedFrames,
  };
}

export function sceneNodesInPaintOrder(scene: CanvasScene, nodeIds: ReadonlySet<string>): CanvasSceneNode[] {
  return [...nodeIds]
    .flatMap((id) => {
      const node = scene.nodesById.get(id);
      return node ? [node] : [];
    })
    .toSorted((left, right) => left.paintOrder - right.paintOrder);
}
