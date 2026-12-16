<script setup lang="ts">
import { computed } from "vue";
import { Group as KonvaGroup, Line as KonvaLine, Rect as KonvaRect, Text as KonvaText } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Line";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Rect";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Text";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasSnapGuide } from "../interaction/canvas-snapping";

const PILL_HEIGHT_PX = 15;
const PILL_FONT_SIZE_PX = 9.5;

const props = defineProps<{ guide: CanvasSnapGuide; zoom: number; palette: CanvasPalette }>();

const guideColor = computed(() => props.palette.guide ?? props.palette.measurement);

const corridor = computed(() => {
  const band = props.guide.band;
  if (!band) return undefined;
  const [x1, y1, x2, y2] = props.guide.points;
  const horizontal = y1 === y2;
  const x = horizontal ? Math.min(x1, x2) : band[0];
  const y = horizontal ? band[0] : Math.min(y1, y2);
  const width = horizontal ? Math.abs(x2 - x1) : band[1] - band[0];
  const height = horizontal ? band[1] - band[0] : Math.abs(y2 - y1);
  if (width <= 0 || height <= 0) return undefined;
  return { x, y, width, height };
});

const pill = computed(() => {
  const [x1, y1, x2, y2] = props.guide.points;
  const distance = Math.hypot(x2 - x1, y2 - y1);
  const text = String(Math.round(distance));
  const width = Math.max(19, text.length * 6 + 9);
  const horizontal = y1 === y2;
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const fitsInside = distance * props.zoom >= (horizontal ? width + 8 : PILL_HEIGHT_PX + 8);
  const offsetX = fitsInside ? -width / 2 : horizontal ? -width / 2 : 6;
  const offsetY = fitsInside ? -PILL_HEIGHT_PX / 2 : horizontal ? -(PILL_HEIGHT_PX + 5) : -PILL_HEIGHT_PX / 2;
  return {
    text,
    width,
    x: midX + offsetX / props.zoom,
    y: midY + offsetY / props.zoom,
  };
});

const ticks = computed(() => {
  const [x1, y1, x2, y2] = props.guide.points;
  const half = 3.5 / props.zoom;
  return y1 === y2
    ? [
        [x1, y1 - half, x1, y1 + half],
        [x2, y2 - half, x2, y2 + half],
      ]
    : [
        [x1 - half, y1, x1 + half, y1],
        [x2 - half, y2, x2 + half, y2],
      ];
});
</script>

<template>
  <KonvaGroup :config="{ listening: false, perfectDrawEnabled: false }">
    <KonvaRect
      v-if="corridor"
      :config="{
        x: corridor.x,
        y: corridor.y,
        width: corridor.width,
        height: corridor.height,
        fill: guideColor,
        opacity: 0.075,
      }"
    />
    <KonvaLine
      :config="{
        points: [...guide.points],
        stroke: guideColor,
        strokeWidth: 1 / zoom,
        opacity: 0.9,
      }"
    />
    <KonvaLine
      v-for="(points, index) in ticks"
      :key="index"
      :config="{
        points,
        stroke: guideColor,
        strokeWidth: 1 / zoom,
        opacity: 0.88,
      }"
    />
    <KonvaGroup :config="{ x: pill.x, y: pill.y }">
      <KonvaRect
        :config="{
          width: pill.width / zoom,
          height: PILL_HEIGHT_PX / zoom,
          fill: guideColor,
          cornerRadius: 3.5 / zoom,
        }"
      />
      <KonvaText
        :config="{
          x: 0,
          y: 2.75 / zoom,
          width: pill.width / zoom,
          height: PILL_HEIGHT_PX / zoom,
          text: pill.text,
          align: 'center',
          fontSize: PILL_FONT_SIZE_PX / zoom,
          fontStyle: '600',
          fontFamily: palette.typography.fontFamily,
          fill: palette.canvas,
        }"
      />
    </KonvaGroup>
  </KonvaGroup>
</template>
