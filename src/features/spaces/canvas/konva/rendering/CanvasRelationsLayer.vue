<script setup lang="ts">
import type Konva from "konva";
import { computed, onScopeDispose, shallowRef, useTemplateRef, watch } from "vue";
import { Arrow as KonvaArrow, type VueKonvaRef } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Arrow";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasConnectorDraft } from "../interaction/connector-gesture-controller";
import type { CanvasDragChannel, CanvasDragTranslation } from "../interaction/drag-translation";
import type { CanvasSceneRelation } from "../scene/canvas-scene";
import { canvasFocusRelationOpacity } from "../scene/focus-dimming";
import { draftRelationPath, type CanvasRelationPath } from "../scene/relation-path";
import { KonvaCanvasLayer } from "./canvas-render-layer";
import CanvasRelationShape from "./CanvasRelationShape.vue";

const RELATIONS_LAYER_CONFIG = {
  id: "canvas-relations-layer",
  perfectDrawEnabled: false,
  listening: true,
} as const;

const props = defineProps<{
  interactive: boolean;
  connectorDraft: CanvasConnectorDraft | undefined;
  dragChannel?: CanvasDragChannel | undefined;
  palette: CanvasPalette;
  relations: readonly CanvasSceneRelation[];
  relationPreviewById: ReadonlyMap<string, CanvasSceneRelation>;
  focusNodeIds: ReadonlySet<string>;
  selectedNodeIds: ReadonlySet<string>;
  selectedRelationIds: ReadonlySet<string>;
  zoom: number;
}>();

function translateRelation(
  relation: CanvasSceneRelation,
  moving: { source: boolean; target: boolean },
  delta: { dx: number; dy: number },
): CanvasSceneRelation {
  const [x0, y0, cx0, cy0, cx1, cy1, x1, y1] = relation.points;
  const sdx = moving.source ? delta.dx : 0;
  const sdy = moving.source ? delta.dy : 0;
  const tdx = moving.target ? delta.dx : 0;
  const tdy = moving.target ? delta.dy : 0;
  const points: CanvasRelationPath = [
    x0 + sdx,
    y0 + sdy,
    cx0 + sdx,
    cy0 + sdy,
    cx1 + tdx,
    cy1 + tdy,
    x1 + tdx,
    y1 + tdy,
  ];
  const mdx = moving.source && moving.target ? delta.dx : delta.dx / 2;
  const mdy = moving.source && moving.target ? delta.dy : delta.dy / 2;
  return {
    ...relation,
    points,
    midpoint: { x: relation.midpoint.x + mdx, y: relation.midpoint.y + mdy },
  };
}

function hasConnectedRelation(
  relations: readonly CanvasSceneRelation[],
  nodeIds: ReadonlySet<string>,
): boolean {
  return relations.some((rel) => nodeIds.has(rel.sourceNodeId) || nodeIds.has(rel.targetNodeId));
}

const activeDrag = shallowRef<CanvasDragTranslation>();

/** Merges O(1) drag translation deltas onto only the visible relations (viewport-bounded). */
const effectiveRelationPreviewById = computed(() => {
  const drag = activeDrag.value;
  if (!drag || (drag.dx === 0 && drag.dy === 0)) return props.relationPreviewById;
  const merged = new Map(props.relationPreviewById);
  for (const rel of props.relations) {
    const base = merged.get(rel.id) ?? rel;
    const source = drag.nodeIds.has(base.sourceNodeId);
    const target = drag.nodeIds.has(base.targetNodeId);
    if (!source && !target) continue;
    merged.set(base.id, translateRelation(base, { source, target }, drag));
  }
  return merged;
});

function relationOpacity(relation: CanvasSceneRelation) {
  return canvasFocusRelationOpacity(
    relation,
    props.focusNodeIds,
    props.selectedNodeIds,
    props.selectedRelationIds.has(relation.key),
  );
}
const emit = defineEmits<{ pointerDown: [relationIds: readonly string[], event: PointerEvent] }>();
const relationsLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("relationsLayer");

function syncRelationsCanvas() {
  const canvas = relationsLayer.value?.getNode().getNativeCanvasElement();
  if (!canvas) return;
  // Sits above DOM node cards (z-17) and dragLayer (z-18) so curves are never occluded, while
  // staying below Konva selection/connector handles (z-20) and world overlays (sibling z-25).
  canvas.style.zIndex = "19";
  canvas.style.pointerEvents = "none";
}

function applyDragFrame(drag: CanvasDragTranslation | undefined) {
  if (!drag || !hasConnectedRelation(props.relations, drag.nodeIds)) {
    if (activeDrag.value !== undefined) activeDrag.value = undefined;
    return;
  }
  activeDrag.value = drag;
}

let stopObservingDrag: (() => void) | undefined;
watch(relationsLayer, syncRelationsCanvas, { flush: "post" });
watch(
  () => props.dragChannel,
  (channel) => {
    stopObservingDrag?.();
    stopObservingDrag = undefined;
    if (activeDrag.value !== undefined) activeDrag.value = undefined;
    if (!channel) return;
    stopObservingDrag = channel.observe(applyDragFrame);
    const current = channel.get();
    if (current) applyDragFrame(current);
  },
  { immediate: true, flush: "post" },
);
watch(
  activeDrag,
  () => {
    relationsLayer.value?.getNode().drawScene();
  },
  { flush: "post" },
);
onScopeDispose(() => {
  stopObservingDrag?.();
  stopObservingDrag = undefined;
});
</script>

<template>
  <KonvaCanvasLayer
    v-if="relations.length || connectorDraft"
    ref="relationsLayer"
    :config="RELATIONS_LAYER_CONFIG"
  >
    <CanvasRelationShape
      v-for="relation in relations"
      :key="relation.key"
      :source-relation="relation"
      :palette="palette"
      :relation-preview-by-id="effectiveRelationPreviewById"
      :opacity="relationOpacity(relation)"
      :selected="selectedRelationIds.has(relation.key)"
      :zoom="zoom"
      @pointer-down="(relationIds, event) => interactive && emit('pointerDown', relationIds, event)"
    />
    <KonvaArrow
      v-if="connectorDraft"
      :config="{
        points: draftRelationPath({
          from: connectorDraft.from,
          fromSide: connectorDraft.sourceSide,
          to: connectorDraft.to,
          toSide: connectorDraft.target?.side,
        }),
        bezier: true,
        stroke: palette.accent,
        fill: palette.accent,
        strokeWidth: 1.5 / zoom,
        pointerLength: 7 / zoom,
        pointerWidth: 6 / zoom,
        lineCap: 'round',
        lineJoin: 'round',
        dash: connectorDraft.target ? undefined : [5 / zoom, 4 / zoom],
        listening: false,
      }"
    />
  </KonvaCanvasLayer>
</template>
