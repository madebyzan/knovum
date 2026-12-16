<script setup lang="ts">
import Konva from "konva";
import { computed, nextTick, onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";
import { Group as KonvaGroup, Line as KonvaLine, Rect as KonvaRect, Text as KonvaText } from "vue-konva/core";
import type { VueKonvaRef } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/Tween";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Line";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Rect";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Text";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasGestureFeedback } from "../interaction/canvas-snapping";
import CanvasSpacingGuide from "./CanvasSpacingGuide.vue";

const ANCHOR_HALF_PX = 3;

const props = defineProps<{
  feedback: CanvasGestureFeedback | undefined;
  palette: CanvasPalette;
  zoom: number;
}>();

const displayedResize = shallowRef(resizeFeedback(props.feedback));
const resizeBadgeGroup = useTemplateRef<VueKonvaRef<Konva.Group>>("resizeBadgeGroup");
let resizeFade: Konva.Tween | undefined;
let fadeGeneration = 0;

const guideColor = computed(() => props.palette.guide ?? props.palette.measurement);
const spacingGuides = computed(
  () => props.feedback?.guides.filter((guide) => guide.kind === "spacing") ?? [],
);
const alignmentGuides = computed(
  () => props.feedback?.guides.filter((guide) => guide.kind === "alignment") ?? [],
);
const anchorCrosses = computed(() => {
  const half = ANCHOR_HALF_PX / props.zoom;
  const seen = new Set<string>();
  const segments: (readonly [number, number, number, number])[] = [];
  for (const { x, y } of props.feedback?.anchors ?? []) {
    const key = `${Math.round(x * 2)},${Math.round(y * 2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    segments.push(
      [x - half, y - half, x + half, y + half],
      [x - half, y + half, x + half, y - half],
    );
  }
  return segments;
});
const badge = computed(() => {
  const resize = displayedResize.value?.resize;
  if (!resize) return undefined;
  const text = `${Math.round(resize.width)} × ${Math.round(resize.height)}`;
  const width = Math.max(66, text.length * 6.8 + 16);
  return { ...resize, text, width };
});

watch(
  () => props.feedback,
  async (feedback) => {
    const generation = ++fadeGeneration;
    const resize = resizeFeedback(feedback);
    resizeFade?.destroy();
    resizeFade = undefined;
    if (resize) {
      displayedResize.value = resize;
      resizeBadgeGroup.value?.getNode()?.opacity(1);
    }
    await nextTick();
    if (generation !== fadeGeneration) return;
    const group = resizeBadgeGroup.value?.getNode();
    if (!group) return;
    if (resize) {
      group.opacity(1);
      return;
    }
    resizeFade = new Konva.Tween({
      node: group,
      opacity: 0,
      duration: 0.16,
      easing: Konva.Easings.EaseOut,
      onFinish: () => {
        resizeFade?.destroy();
        resizeFade = undefined;
        if (generation === fadeGeneration) displayedResize.value = undefined;
      },
    });
    resizeFade.play();
  },
);

onBeforeUnmount(() => resizeFade?.destroy());

function resizeFeedback(feedback: CanvasGestureFeedback | undefined) {
  if (!feedback?.resize) return undefined;
  return {
    resize: feedback.resize,
    measurement: feedback.guides.find(({ kind }) => kind === "measurement"),
  };
}
</script>

<template>
  <KonvaGroup :config="{ listening: false, perfectDrawEnabled: false }">
    <CanvasSpacingGuide
      v-for="(guide, index) in spacingGuides"
      :key="`spacing:${guide.points[0] === guide.points[2] ? 'v' : 'h'}:${index}`"
      :guide="guide"
      :palette="palette"
      :zoom="zoom"
    />
    <KonvaLine
      v-for="(guide, index) in alignmentGuides"
      :key="`alignment:${index}`"
      :config="{
        points: [...guide.points],
        stroke: guideColor,
        strokeWidth: 1 / zoom,
        opacity: 0.9,
      }"
    />
    <KonvaLine
      v-for="(points, index) in anchorCrosses"
      :key="`anchor:${index}`"
      :config="{
        points: [...points],
        stroke: guideColor,
        strokeWidth: 1.15 / zoom,
        lineCap: 'round',
        opacity: 0.94,
      }"
    />
    <KonvaGroup v-if="badge" ref="resizeBadgeGroup">
      <KonvaLine
        v-if="displayedResize?.measurement"
        :config="{
          points: [...displayedResize.measurement.points],
          stroke: palette.measurement,
          strokeWidth: 1.25 / zoom,
          dash: [3 / zoom, 4 / zoom],
          lineCap: 'round',
          opacity: 0.92,
        }"
      />
      <KonvaGroup
        :config="{
          x: badge.x - badge.width / 2 / zoom,
          y: badge.y,
        }"
      >
        <KonvaRect
          :config="{
            width: badge.width / zoom,
            height: 22 / zoom,
            fill: palette.foreground,
            cornerRadius: 6 / zoom,
          }"
        />
        <KonvaText
          :config="{
            x: 0,
            y: 5 / zoom,
            width: badge.width / zoom,
            text: badge.text,
            align: 'center',
            fontSize: 11 / zoom,
            fontStyle: '500',
            fontFamily: palette.typography.fontFamily,
            fill: palette.canvas,
          }"
        />
      </KonvaGroup>
    </KonvaGroup>
  </KonvaGroup>
</template>
