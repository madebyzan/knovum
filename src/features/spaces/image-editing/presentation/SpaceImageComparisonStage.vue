<script setup lang="ts">
import { useTemplateRef } from "vue";

import type { ComparisonMode } from "../comparison/comparison-view";
import SpaceImageComparisonSideBySide from "./SpaceImageComparisonSideBySide.vue";
import SpaceImageComparisonSplit from "./SpaceImageComparisonSplit.vue";
import SpaceImageComparisonZoom from "./SpaceImageComparisonZoom.vue";
import { useImageComparisonStage } from "./use-image-comparison-stage";

const props = defineProps<{
  before: string;
  after: string;
  mode: ComparisonMode;
  holdOriginal: boolean;
}>();

const stage = useTemplateRef<HTMLElement>("stage");
const ctrl = useImageComparisonStage({
  stage,
  mode: () => props.mode,
  holdOriginal: () => props.holdOriginal,
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div
      ref="stage"
      class="relative min-h-0 flex-1 touch-none overflow-hidden select-none"
      :class="ctrl.dragging.value === 'pan' ? 'cursor-grabbing' : 'cursor-grab'"
      @pointerdown="ctrl.begin"
      @pointermove="ctrl.move"
      @pointerup="ctrl.dragging.value = undefined"
      @pointercancel="ctrl.dragging.value = undefined"
      @wheel.prevent="ctrl.zoom"
      @dblclick="ctrl.toggle"
    >
      <SpaceImageComparisonSplit
        v-if="mode === 'split'"
        :before="before"
        :after="after"
        :stage-width="ctrl.width.value"
        :divider-x="ctrl.dividerX.value"
        :span="ctrl.span.value"
        :picture-style="ctrl.pictureStyle.value"
        :before-size="ctrl.beforeSize.value"
        :after-size="ctrl.afterSize.value"
        :peek-original="ctrl.peekOriginal.value"
        @measure-before="ctrl.measureBefore"
        @measure-after="ctrl.measureAfter"
        @nudge="ctrl.nudge"
        @reset-split="ctrl.split.value = 0.5"
      />
      <SpaceImageComparisonSideBySide
        v-else
        :before="before"
        :after="after"
        :span="ctrl.span.value"
        :picture-style="ctrl.pictureStyle.value"
        :before-size="ctrl.beforeSize.value"
        :after-size="ctrl.afterSize.value"
        @measure-before="ctrl.measureBefore"
        @measure-after="ctrl.measureAfter"
      />
    </div>

    <SpaceImageComparisonZoom
      v-if="ctrl.presets.value"
      :scale="ctrl.view.value?.scale ?? 1"
      :presets="ctrl.presets.value"
      :mode="mode"
      :before-size="ctrl.beforeSize.value"
      :after-size="ctrl.afterSize.value"
      @step="ctrl.step"
      @show="ctrl.showPreset"
    />
  </div>
</template>
