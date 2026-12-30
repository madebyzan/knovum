<script setup lang="ts">
import { ArrowRight, ZoomIn, ZoomOut } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import {
  formatComparisonDimension,
  type ComparisonMode,
  type ComparisonSize,
} from "../comparison/comparison-view";

defineProps<{
  scale: number;
  mode: ComparisonMode;
  beforeSize: ComparisonSize | undefined;
  afterSize: ComparisonSize | undefined;
  presets: { fitted: boolean; actualSize: boolean; zoom200: boolean; zoomOut: boolean; zoomIn: boolean };
}>();

const emit = defineEmits<{
  step: [direction: 1 | -1];
  show: [preset: "fitted" | "actualSize" | "zoom200"];
}>();

const { t } = useI18n();
const CONTROL =
  "grid h-7.5 place-items-center rounded-md font-medium whitespace-nowrap transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-white/15 aria-pressed:text-white";
</script>

<template>
  <footer
    class="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-t border-white/[0.07] bg-[#141518] px-5 select-none"
  >
    <div class="hidden min-w-0 items-center gap-1.5 text-caption-sm text-white/55 tabular-nums sm:flex">
      <template v-if="beforeSize && afterSize">
        <span class="truncate"
          >{{ t("spaces.media.imageComparison.before") }} {{ formatComparisonDimension(beforeSize) }}</span
        >
        <ArrowRight class="size-3 shrink-0 text-white/35" :stroke-width="1.75" />
        <span class="truncate text-white/80"
          >{{ t("spaces.media.imageComparison.after") }} {{ formatComparisonDimension(afterSize) }}</span
        >
      </template>
    </div>

    <div
      class="flex h-9 items-center gap-0.5 rounded-lg bg-white/[0.05] px-1 text-caption-sm text-white/75 ring-1 ring-white/[0.08]"
    >
      <UiTooltip :text="t('spaces.media.imageComparison.zoomOut')" side="top">
        <button
          type="button"
          :class="[CONTROL, 'w-7.5']"
          :aria-label="t('spaces.media.imageComparison.zoomOut')"
          :disabled="!presets.zoomOut"
          @click="emit('step', -1)"
        >
          <ZoomOut class="size-3.5" :stroke-width="1.75" />
        </button>
      </UiTooltip>
      <span class="min-w-11 text-center font-medium text-white tabular-nums">
        {{ Math.round(scale * 100) }}%
      </span>
      <UiTooltip :text="t('spaces.media.imageComparison.zoomIn')" side="top">
        <button
          type="button"
          :class="[CONTROL, 'w-7.5']"
          :aria-label="t('spaces.media.imageComparison.zoomIn')"
          :disabled="!presets.zoomIn"
          @click="emit('step', 1)"
        >
          <ZoomIn class="size-3.5" :stroke-width="1.75" />
        </button>
      </UiTooltip>

      <span class="mx-1 h-3.5 w-px bg-white/12" />

      <button
        type="button"
        :class="[CONTROL, 'px-2.5']"
        :aria-pressed="presets.fitted"
        @click="emit('show', 'fitted')"
      >
        {{ t("spaces.media.imageComparison.fit") }}
      </button>
      <UiTooltip :text="t('spaces.media.imageComparison.actualSize')" side="top">
        <button
          type="button"
          :class="[CONTROL, 'px-2 tabular-nums']"
          :aria-label="t('spaces.media.imageComparison.actualSize')"
          :aria-pressed="presets.actualSize"
          @click="emit('show', 'actualSize')"
        >
          100%
        </button>
      </UiTooltip>
      <button
        type="button"
        :class="[CONTROL, 'px-2 tabular-nums']"
        :aria-pressed="presets.zoom200"
        @click="emit('show', 'zoom200')"
      >
        200%
      </button>
    </div>

    <div class="hidden justify-end text-caption-sm text-white/40 md:flex">
      <span v-if="mode === 'split'">{{ t("spaces.media.imageComparison.holdSpaceHint") }}</span>
    </div>
  </footer>
</template>
