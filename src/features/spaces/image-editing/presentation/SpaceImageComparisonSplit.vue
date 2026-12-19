<script setup lang="ts">
import { ChevronsLeftRight } from "@lucide/vue";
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
  stageWidth: number;
  dividerX: number;
  span: ComparisonSpan | undefined;
  pictureStyle: CSSProperties;
  beforeSize: ComparisonSize | undefined;
  afterSize: ComparisonSize | undefined;
  peekOriginal: boolean;
}>();

const emit = defineEmits<{
  measureBefore: [event: Event];
  measureAfter: [event: Event];
  nudge: [event: KeyboardEvent];
  resetSplit: [];
}>();

const { t } = useI18n();
const frameBackdropStyle = computed<CSSProperties>(() => comparisonBackdropStyle(props.span));
const showBeforeBadge = computed(
  () => !props.peekOriginal && Boolean(props.span && props.dividerX - props.span.left > 88),
);
const showAfterBadge = computed(
  () => !props.peekOriginal && Boolean(props.span && props.span.right - props.dividerX > 88),
);
const clipRightPx = computed(() => (props.peekOriginal ? 0 : Math.max(0, props.stageWidth - props.dividerX)));
</script>

<template>
  <div
    class="pointer-events-none absolute shadow-[0_18px_48px_rgb(0_0_0/0.55),0_0_0_1px_rgb(255_255_255/0.09)]"
    :style="frameBackdropStyle"
  />

  <div class="absolute top-0 left-0 origin-top-left" :style="pictureStyle">
    <img :src="after" alt="" draggable="false" class="size-full" @load="emit('measureAfter', $event)" />
  </div>

  <div class="absolute inset-0" :style="{ clipPath: `inset(0 ${clipRightPx}px 0 0)` }">
    <div class="absolute top-0 left-0 origin-top-left" :style="pictureStyle">
      <img :src="before" alt="" draggable="false" class="size-full" @load="emit('measureBefore', $event)" />
    </div>
  </div>

  <div
    v-if="span && !peekOriginal"
    data-comparison-divider
    class="absolute flex w-8 -translate-x-1/2 cursor-ew-resize justify-center"
    :style="{ left: `${dividerX}px`, top: `${span.top}px`, height: `${span.bottom - span.top}px` }"
    @dblclick.stop="emit('resetSplit')"
  >
    <span class="h-full w-[1.5px] bg-white/95 shadow-[0_0_0_0.5px_rgb(0_0_0/0.45),0_0_12px_rgb(0_0_0/0.4)]" />
    <span
      role="slider"
      tabindex="0"
      aria-orientation="horizontal"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="stageWidth > 0 ? Math.round((dividerX / stageWidth) * 100) : 50"
      :aria-label="t('spaces.media.imageComparison.divider')"
      :title="t('spaces.media.imageComparison.resetDivider')"
      class="absolute top-1/2 left-1/2 grid h-9 w-6 -translate-1/2 place-items-center rounded-full bg-neutral-950/85 text-white shadow-[0_4px_16px_rgb(0_0_0/0.5)] ring-1 ring-white/30 backdrop-blur-md transition-[transform,background-color] duration-150 outline-none hover:scale-105 hover:bg-neutral-900 focus-visible:ring-2 focus-visible:ring-white"
      @keydown="emit('nudge', $event)"
    >
      <ChevronsLeftRight class="size-3.5" :stroke-width="2" />
    </span>
  </div>

  <template v-if="span">
    <span
      class="pointer-events-none absolute inline-flex items-center gap-1.5 rounded-md bg-neutral-950/76 px-2.5 py-1 text-caption-sm font-medium text-white/95 ring-1 ring-white/14 backdrop-blur-md transition-opacity duration-150"
      :class="showBeforeBadge ? 'opacity-100' : 'opacity-0'"
      :style="{ left: `${span.left + 12}px`, top: `${span.top + 12}px` }"
    >
      <span>{{ t("spaces.media.imageComparison.before") }}</span>
      <span v-if="beforeSize" class="text-[11px] font-normal text-white/60 tabular-nums">
        {{ formatComparisonDimension(beforeSize) }}
      </span>
    </span>

    <span
      class="pointer-events-none absolute inline-flex items-center gap-1.5 rounded-md bg-neutral-950/76 px-2.5 py-1 text-caption-sm font-medium text-white/95 ring-1 ring-white/14 backdrop-blur-md transition-opacity duration-150"
      :class="showAfterBadge ? 'opacity-100' : 'opacity-0'"
      :style="{ left: `${span.right - 12}px`, top: `${span.top + 12}px`, transform: 'translateX(-100%)' }"
    >
      <span>{{ t("spaces.media.imageComparison.after") }}</span>
      <span v-if="afterSize" class="text-[11px] font-normal text-white/60 tabular-nums">
        {{ formatComparisonDimension(afterSize) }}
      </span>
    </span>

    <span
      v-if="peekOriginal"
      class="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-neutral-950/85 px-3 py-1 text-caption-sm font-medium text-white ring-1 ring-white/18 backdrop-blur-md"
      :style="{ top: `${span.top + 12}px` }"
    >
      {{ t("spaces.media.imageComparison.viewingOriginal") }}
    </span>
  </template>
</template>
