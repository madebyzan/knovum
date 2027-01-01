<script setup lang="ts">
import type Konva from "konva";
import { computed, useTemplateRef, watch } from "vue";
import { Rect as KonvaRect, type VueKonvaRef } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Rect";

import type { CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import { KonvaCanvasLayer } from "./canvas-render-layer";

const props = withDefaults(
  defineProps<{
    bounds: CanvasRect | undefined;
    layerId?: string;
    palette: CanvasPalette;
    zoom: number;
  }>(),
  { layerId: "canvas-marquee-layer" },
);
const marqueeLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("marqueeLayer");
const layerConfig = computed(() => ({ id: props.layerId, listening: false }));

function syncMarqueeCanvas() {
  const canvas = marqueeLayer.value?.getNode().getNativeCanvasElement();
  if (!canvas) return;
  canvas.style.zIndex = "21";
  canvas.style.pointerEvents = "none";
  canvas.dataset.thumbnailExclude = "";
}

watch(marqueeLayer, syncMarqueeCanvas, { flush: "post", immediate: true });
watch(
  () => props.bounds,
  () => {
    marqueeLayer.value?.getNode().drawScene();
  },
  { flush: "post" },
);
</script>

<template>
  <KonvaCanvasLayer v-if="bounds" ref="marqueeLayer" :config="layerConfig">
    <KonvaRect
      :config="{
        ...bounds,
        fill: palette.accent,
        opacity: 0.08,
        stroke: palette.accent,
        strokeWidth: 1 / zoom,
      }"
    />
  </KonvaCanvasLayer>
</template>
