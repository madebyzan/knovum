<script setup lang="ts">
import { Layer as KonvaLayer, Rect as KonvaRect } from "vue-konva/core";

import type { CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasPalette } from "../../workbench/use-canvas-palette";

defineProps<{
  bounds: readonly CanvasRect[];
  palette: CanvasPalette;
  zoom: number;
}>();
</script>

<template>
  <KonvaLayer v-if="bounds.length" :config="{ id: 'canvas-section-candidate-feedback', listening: false }">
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
