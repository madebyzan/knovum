<script setup lang="ts">
import type Konva from "konva";
import { useTemplateRef, watch } from "vue";
import { Arrow as KonvaArrow, type VueKonvaRef } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Arrow";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasConnectorDraft } from "../interaction/connector-gesture-controller";
import type { CanvasSceneRelation } from "../scene/canvas-scene";
import { canvasFocusRelationOpacity } from "../scene/focus-dimming";
import { draftRelationPath } from "../scene/relation-path";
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
  palette: CanvasPalette;
  relations: readonly CanvasSceneRelation[];
  relationPreviewById: ReadonlyMap<string, CanvasSceneRelation>;
  focusNodeIds: ReadonlySet<string>;
  selectedNodeIds: ReadonlySet<string>;
  selectedRelationIds: ReadonlySet<string>;
  zoom: number;
}>();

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
  // Sits above DOM node cards (z-17) so curves are never occluded, while staying below
  // Konva selection/connector handles (z-20) and world overlays (sibling z-25).
  canvas.style.zIndex = "18";
  canvas.style.pointerEvents = "none";
}

watch(relationsLayer, syncRelationsCanvas, { flush: "post" });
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
      :relation-preview-by-id="relationPreviewById"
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
