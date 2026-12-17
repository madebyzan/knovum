<script setup lang="ts">
import Konva from "konva";
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from "vue";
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
import { drawCanvasSnapFeedback } from "./draw-snap-feedback";

const props = defineProps<{
  feedback: CanvasGestureFeedback | undefined;
  palette: CanvasPalette;
  zoom: number;
}>();

const feedbackRoot = useTemplateRef<VueKonvaRef<Konva.Group>>("feedbackRoot");
const resizeBadgeGroup = useTemplateRef<VueKonvaRef<Konva.Group>>("resizeBadgeGroup");
const displayedResize = shallowRef(resizeFeedback(props.feedback));
let guideShape: Konva.Shape | undefined;
let resizeFade: Konva.Tween | undefined;
let fadeGeneration = 0;

const badge = computed(() => {
  const resize = displayedResize.value?.resize;
  if (!resize) return undefined;
  const text = `${Math.round(resize.width)} × ${Math.round(resize.height)}`;
  const width = Math.max(66, text.length * 6.8 + 16);
  return { ...resize, text, width };
});

onMounted(() => {
  const root = feedbackRoot.value?.getNode();
  if (!root) return;
  guideShape = new Konva.Shape({
    listening: false,
    perfectDrawEnabled: false,
    sceneFunc: (context) => {
      drawCanvasSnapFeedback(
        Reflect.get(context, "_context") as CanvasRenderingContext2D,
        props.feedback,
        props.palette,
        props.zoom,
      );
    },
  });
  root.add(guideShape);
  guideShape.moveToBottom();
  root.getLayer()?.batchDraw();
});

// Only observe `feedback?.resize` so high-frequency drag snap updates never schedule an async resize-fade watcher.
watch(
  () => props.feedback?.resize,
  async () => {
    const generation = ++fadeGeneration;
    const resize = resizeFeedback(props.feedback);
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

onBeforeUnmount(() => {
  resizeFade?.destroy();
  guideShape?.destroy();
  guideShape = undefined;
});

function resizeFeedback(feedback: CanvasGestureFeedback | undefined) {
  if (!feedback?.resize) return undefined;
  return {
    resize: feedback.resize,
    measurement: feedback.guides.find(({ kind }) => kind === "measurement"),
  };
}
</script>

<template>
  <KonvaGroup ref="feedbackRoot" :config="{ listening: false, perfectDrawEnabled: false }">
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
