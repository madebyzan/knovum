<script setup lang="ts">
import type Konva from "konva";
import { useTemplateRef, watch } from "vue";
import { Layer as KonvaLayer, Rect as KonvaRect, type VueKonvaRef } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Rect";

import type { CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasPalette } from "../../host/use-canvas-palette";

const props = defineProps<{ bounds: CanvasRect | undefined; palette: CanvasPalette; zoom: number }>();
const marqueeLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("marqueeLayer");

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
  <KonvaLayer ref="marqueeLayer" :config="{ id: 'canvas-marquee-layer', listening: false }">
    <KonvaRect
      v-if="bounds"
      :config="{
        ...bounds,
        fill: palette.accent,
        opacity: 0.08,
        stroke: palette.accent,
        strokeWidth: 1 / zoom,
      }"
    />
  </KonvaLayer>
</template>
