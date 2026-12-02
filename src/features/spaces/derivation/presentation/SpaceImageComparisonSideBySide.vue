<script setup lang="ts">
import { computed, type CSSProperties } from "vue";
import { useI18n } from "vue-i18n";

import {
  comparisonBackdropStyle,
  formatComparisonDimension,
  type ComparisonSize,
  type ComparisonSpan,
} from "../comparison/comparison-view";

const props = defineProps<{
  before: string;
  after: string;
  span: ComparisonSpan | undefined;
  pictureStyle: CSSProperties;
  beforeSize: ComparisonSize | undefined;
  afterSize: ComparisonSize | undefined;
}>();

const emit = defineEmits<{
  measureBefore: [event: Event];
  measureAfter: [event: Event];
}>();

const { t } = useI18n();
const frameBackdropStyle = computed<CSSProperties>(() => comparisonBackdropStyle(props.span));
</script>

<template>
  <div class="grid size-full grid-cols-2 gap-px bg-white/10">
    <div data-comparison-pane class="relative overflow-hidden bg-[#111214]">
      <div
        class="pointer-events-none absolute shadow-[0_18px_48px_rgb(0_0_0/0.55),0_0_0_1px_rgb(255_255_255/0.09)]"
        :style="frameBackdropStyle"
      />
      <div class="absolute top-0 left-0 origin-top-left" :style="pictureStyle">
        <img :src="before" alt="" draggable="false" class="size-full" @load="emit('measureBefore', $event)" />
      </div>
      <span
        class="pointer-events-none absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 rounded-md bg-neutral-950/76 px-2.5 py-1 text-caption-sm font-medium text-white/95 ring-1 ring-white/14 backdrop-blur-md"
      >
        <span>{{ t("spaces.media.imageComparison.before") }}</span>
        <span v-if="beforeSize" class="text-[11px] font-normal text-white/60 tabular-nums">
          {{ formatComparisonDimension(beforeSize) }}
        </span>
      </span>
    </div>

    <div data-comparison-pane class="relative overflow-hidden bg-[#111214]">
      <div
        class="pointer-events-none absolute shadow-[0_18px_48px_rgb(0_0_0/0.55),0_0_0_1px_rgb(255_255_255/0.09)]"
        :style="frameBackdropStyle"
      />
      <div class="absolute top-0 left-0 origin-top-left" :style="pictureStyle">
        <img :src="after" alt="" draggable="false" class="size-full" @load="emit('measureAfter', $event)" />
      </div>
      <span
        class="pointer-events-none absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 rounded-md bg-neutral-950/76 px-2.5 py-1 text-caption-sm font-medium text-white/95 ring-1 ring-white/14 backdrop-blur-md"
      >
        <span>{{ t("spaces.media.imageComparison.after") }}</span>
        <span v-if="afterSize" class="text-[11px] font-normal text-white/60 tabular-nums">
          {{ formatComparisonDimension(afterSize) }}
        </span>
      </span>
    </div>
  </div>
</template>
