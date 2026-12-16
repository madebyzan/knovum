<script setup lang="ts">
import type Konva from "konva";
import { useTemplateRef, watch } from "vue";
import { Layer as KonvaLayer, Rect as KonvaRect, type VueKonvaRef } from "vue-konva/core";

import type { CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasPalette } from "../../host/use-canvas-palette";

const props = defineProps<{
  bounds: readonly CanvasRect[];
  palette: CanvasPalette;
  zoom: number;
}>();
const candidateLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("candidateLayer");

function syncCandidateCanvas() {
  const canvas = candidateLayer.value?.getNode().getNativeCanvasElement();
  if (!canvas) return;
  canvas.style.zIndex = "21";
  canvas.style.pointerEvents = "none";
  canvas.dataset.thumbnailExclude = "";
}

watch(candidateLayer, syncCandidateCanvas, { flush: "post", immediate: true });
watch(
  () => props.bounds,
  () => {
    candidateLayer.value?.getNode().drawScene();
  },
  { flush: "post" },
);
</script>

<template>
  <KonvaLayer ref="candidateLayer" :config="{ id: 'canvas-section-candidate-feedback', listening: false }">
    <KonvaRect
      v-for="(frame, index) in bounds"
      :key="index"
      :config="{
        ...frame,
        stroke: palette.accent,
        strokeWidth: 2 / zoom,
        dash: [7 / zoom, 5 / zoom],
        opacity: 0.72,
        cornerRadius: 5 / zoom,
        perfectDrawEnabled: false,
      }"
    />
  </KonvaLayer>
</template>
