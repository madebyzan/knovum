<script setup lang="ts">
import { Group as KonvaGroup, Rect as KonvaRect, Text as KonvaText } from "vue-konva/core";

import type { CanvasPalette } from "../../host/use-canvas-palette";

withDefaults(
  defineProps<{
    x: number;
    y?: number;
    width: number;
    text: string;
    collapsed?: boolean;
    zoom?: number;
    palette: CanvasPalette;
  }>(),
  { y: 10, collapsed: false, zoom: 1 },
);
</script>

<template>
  <KonvaGroup :config="{ x, y, listening: false }">
    <KonvaRect
      :config="{
        width,
        height: 20,
        fill: collapsed ? palette.canvas : palette.border,
        opacity: collapsed ? 0.95 : 0.55,
        stroke: collapsed ? palette.border : undefined,
        strokeWidth: collapsed ? 1 / zoom : 0,
        cornerRadius: 10,
        perfectDrawEnabled: false,
      }"
    />
    <KonvaText
      :config="{
        width,
        height: 20,
        text,
        align: 'center',
        verticalAlign: 'middle',
        fill: palette.foregroundSecondary,
        fontFamily: palette.typography.fontFamily,
        fontSize: Math.max(10, palette.typography.captionSize - 1),
        fontStyle: '600',
      }"
    />
  </KonvaGroup>
</template>
