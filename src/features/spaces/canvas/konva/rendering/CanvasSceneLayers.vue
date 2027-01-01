<script setup lang="ts">
import type Konva from "konva";
import { computed, onScopeDispose, shallowRef, toRef, useTemplateRef, watch } from "vue";
import type { VueKonvaRef } from "vue-konva/core";

import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasGestureFeedback } from "../interaction/canvas-snapping";
import type { CanvasConnectorDraft } from "../interaction/connector-gesture-controller";
import type { CanvasDragChannel } from "../interaction/drag-translation";
import type { CanvasResizeSnapFeedback } from "../interaction/resize-snap-guides";
import type { CanvasScene, CanvasSceneRelation } from "../scene/canvas-scene";
import type { CanvasConnectorSide } from "../scene/connector-geometry";
import type { CanvasSelectionTransformPolicy } from "../selection/selection-transform-policy";
import { KonvaCanvasLayer } from "./canvas-render-layer";
import CanvasConnectionTargetHighlight from "./CanvasConnectionTargetHighlight.vue";
import CanvasConnectorControls from "./CanvasConnectorControls.vue";
import CanvasInteractionFeedback from "./CanvasInteractionFeedback.vue";
import CanvasNodeShape from "./CanvasNodeShape.vue";
import CanvasRelationsLayer from "./CanvasRelationsLayer.vue";
import CanvasSelectionTransformer from "./CanvasSelectionTransformer.vue";
import { useCanvasOverviewLayer } from "./use-canvas-overview-layer";
import { sceneNodesInPaintOrder, useCanvasSceneLayerProjection } from "./use-canvas-scene-layer-projection";

const OVERVIEW_LAYER_CONFIG = { id: "canvas-overview-layer", listening: false } as const;
const NODE_LAYER_CONFIG = { id: "canvas-node-layer", listening: true } as const;
const DRAG_LAYER_CONFIG = { id: "canvas-drag-layer", listening: false } as const;
const INTERACTION_LAYER_CONFIG = { id: "canvas-interaction-layer", listening: true } as const;

function relayPointerDown(nodeId: string, event: Konva.KonvaEventObject<PointerEvent>) {
  emit("pointerDown", nodeId, event);
}
const props = defineProps<{
  spaceId?: string;
  interactive: boolean;
  renderingEnabled?: boolean;
  selectionChromeVisible: boolean;
  connectorDraft: CanvasConnectorDraft | undefined;
  dragChannel?: CanvasDragChannel | undefined;
  feedback: CanvasGestureFeedback | undefined;
  palette: CanvasPalette;
  layoutPreviewByNodeId: ReadonlyMap<string, CanvasNodeLayoutV1>;
  relationPreviewById: ReadonlyMap<string, CanvasSceneRelation>;
  scene: CanvasScene;
  focusNodeIds: ReadonlySet<string>;
  selectedNodeIds: ReadonlySet<string>;
  selectedRelationIds: ReadonlySet<string>;
  transformPolicy: CanvasSelectionTransformPolicy;
  zoom: number;
  stage?: Konva.Stage;
  visibleNodeIds: ReadonlySet<string>;
  /** The visible nodes that mount their content; every other visible node is drawn as its overview. */
  contentNodeIds: ReadonlySet<string>;
  /** Visible nodes scheduled to mount as DOM cards; rendered as calm skeletons until admitted. */
  targetContentNodeIds?: ReadonlySet<string>;
  domRequiredIds?: ReadonlySet<string>;
  visibleRelationIds: ReadonlySet<string>;
  panning?: boolean;
}>();
const emit = defineEmits<{
  activate: [nodeId: string];
  connectorStart: [nodeId: string, side: CanvasConnectorSide];
  pointerDown: [nodeId: string, event: Konva.KonvaEventObject<PointerEvent>];
  relationPointerDown: [relationIds: readonly string[], event: PointerEvent];
  resizeSnap: [feedback: CanvasResizeSnapFeedback];
  transform: [proportionalAnchor?: string];
  transformEnd: [];
  transformStart: [];
}>();
const transformingSelection = shallowRef(false);
const dragActive = shallowRef(false);
const interactionLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("interactionLayer");
const overviewLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("overviewLayer");
const dragLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("dragLayer");
useCanvasOverviewLayer({
  spaceId: () => props.spaceId,
  layer: computed(() => overviewLayer.value?.getNode()),
  dragLayer: computed(() => dragLayer.value?.getNode()),
  dragChannel: () => props.dragChannel,
  nodes: computed(() =>
    sceneNodesInPaintOrder(
      props.scene,
      new Set([...props.visibleNodeIds].filter((id) => !props.contentNodeIds.has(id))),
    ),
  ),
  scene: toRef(props, "scene"),
  contentNodeIds: toRef(props, "contentNodeIds"),
  targetContentNodeIds: () => props.targetContentNodeIds,
  domRequiredIds: () => props.domRequiredIds,
  renderingEnabled: () => props.renderingEnabled ?? true,
  panning: () => Boolean(props.panning),
  layoutPreviewByNodeId: () => props.layoutPreviewByNodeId,
  palette: toRef(props, "palette"),
  zoom: toRef(props, "zoom"),
  focusNodeIds: toRef(props, "focusNodeIds"),
  selectedNodeIds: toRef(props, "selectedNodeIds"),
});
const {
  connectorNode,
  connectorTargetNode,
  resizeSnapFrames,
  selectedFrames,
  selectedProxyNodes,
  visibleRelations,
} = useCanvasSceneLayerProjection(props);

const hasTransformer = computed(
  () => Boolean(props.stage) && !props.connectorDraft && selectedFrames.value.length > 0,
);
const hasTargetHighlight = computed(() => Boolean(props.connectorDraft?.target && connectorTargetNode.value));
const hasInteractionContent = computed(
  () =>
    hasTransformer.value ||
    Boolean(connectorNode.value) ||
    hasTargetHighlight.value ||
    Boolean(props.feedback),
);

function beginSelectionTransform() {
  transformingSelection.value = true;
  emit("transformStart");
}

function finishSelectionTransform() {
  transformingSelection.value = false;
  emit("transformEnd");
}

function syncInteractionCanvas() {
  const canvas = interactionLayer.value?.getNode().getNativeCanvasElement();
  if (!canvas) return;
  canvas.style.zIndex = "20";
  canvas.style.pointerEvents = "none";
  canvas.dataset.thumbnailExclude = "";
}

function syncDragCanvas() {
  const canvas = dragLayer.value?.getNode().getNativeCanvasElement();
  if (!canvas) return;
  // Sits above sections (15), groups (16), and DOM cards (17) so dragged overview nodes
  // never slide under stationary surfaces, while staying below relations (19) and selection chrome (20).
  canvas.style.zIndex = "18";
  canvas.style.pointerEvents = "none";
}

let stopObservingDrag: (() => void) | undefined;
watch(
  () => props.dragChannel,
  (channel) => {
    stopObservingDrag?.();
    stopObservingDrag = undefined;
    dragActive.value = Boolean(channel?.get());
    if (!channel) return;
    stopObservingDrag = channel.observe((translation) => {
      dragActive.value = Boolean(translation);
    });
  },
  { flush: "sync", immediate: true },
);
onScopeDispose(() => {
  stopObservingDrag?.();
  stopObservingDrag = undefined;
});

watch(interactionLayer, syncInteractionCanvas, { flush: "post", immediate: true });
watch(dragLayer, syncDragCanvas, { flush: "post", immediate: true });
// During drag, `konvaGlobal.autoDrawEnabled` is false so vue-konva prop updates do not trigger
// Konva `batchDraw()`. Explicitly flush `interactionLayer` whenever feedback or connectorDraft updates.
watch(
  () => [props.feedback, props.connectorDraft, props.selectionChromeVisible] as const,
  () => {
    interactionLayer.value?.getNode().drawScene();
  },
  { flush: "post" },
);
</script>

<template>
  <KonvaCanvasLayer ref="overviewLayer" :config="OVERVIEW_LAYER_CONFIG" />
  <KonvaCanvasLayer v-if="selectedProxyNodes.length > 0" ref="nodeLayer" :config="NODE_LAYER_CONFIG">
    <CanvasNodeShape
      :interactive="interactive"
      v-for="sceneNode in selectedProxyNodes"
      :key="sceneNode.node.id"
      :scene-node="sceneNode"
      :palette="palette"
      @activate="emit('activate', $event)"
      @pointer-down="relayPointerDown"
    />
  </KonvaCanvasLayer>
  <KonvaCanvasLayer v-if="dragActive" ref="dragLayer" :config="DRAG_LAYER_CONFIG" />
  <CanvasRelationsLayer
    :interactive="interactive"
    :connector-draft="connectorDraft"
    :drag-channel="dragChannel"
    :palette="palette"
    :relations="visibleRelations"
    :relation-preview-by-id="relationPreviewById"
    :focus-node-ids="focusNodeIds"
    :selected-node-ids="selectedNodeIds"
    :selected-relation-ids="selectedRelationIds"
    :zoom="zoom"
    @pointer-down="(relationIds, event) => emit('relationPointerDown', relationIds, event)"
  />
  <KonvaCanvasLayer v-if="hasInteractionContent" ref="interactionLayer" :config="INTERACTION_LAYER_CONFIG">
    <CanvasSelectionTransformer
      v-if="hasTransformer && stage"
      :interactive="interactive"
      :visible="selectionChromeVisible"
      :policy="transformPolicy"
      :palette="palette"
      :selected-frames="selectedFrames"
      :snap-frames="resizeSnapFrames"
      :zoom="zoom"
      :stage="stage"
      @transform="emit('transform', $event)"
      @transform-start="beginSelectionTransform"
      @transform-end="finishSelectionTransform"
      @resize-snap="emit('resizeSnap', $event)"
    />
    <CanvasConnectorControls
      :interactive="interactive"
      :node="connectorNode"
      :palette="palette"
      :visible="selectionChromeVisible && !connectorDraft && !transformingSelection"
      :zoom="zoom"
      @start="(nodeId, side) => emit('connectorStart', nodeId, side)"
    />
    <CanvasConnectionTargetHighlight
      v-if="hasTargetHighlight && connectorDraft?.target && connectorTargetNode"
      :scene-node="connectorTargetNode"
      :palette="palette"
      :target="connectorDraft.target"
      :zoom="zoom"
    />
    <CanvasInteractionFeedback :feedback="feedback" :palette="palette" :zoom="zoom" />
  </KonvaCanvasLayer>
</template>
