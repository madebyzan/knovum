<script setup lang="ts">
import { Volume2, VolumeX } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiSelect from "../../../../../shared/ui/UiSelect.vue";
import type { CanvasGenerator } from "../canvas-generator";
import { useCanvasGeneratorStore } from "../generator-store";
import { useGeneratorSpec } from "./use-generator-spec";

const QUALITY_LABEL_KEYS: Record<string, string> = {
  low: "spaces.creation.generator.qualities.low",
  medium: "spaces.creation.generator.qualities.medium",
  high: "spaces.creation.generator.qualities.high",
  xhigh: "spaces.creation.generator.qualities.xhigh",
  max: "spaces.creation.generator.qualities.max",
};

/**
 * The output's shape: aspect ratio, resolution, rendering quality, duration, and audio toggle.
 * Pure typographic controls matching Knovum's calm desktop language — no decorative icon clutter.
 */
const props = defineProps<{ generator: CanvasGenerator }>();
const { t } = useI18n();
const store = useCanvasGeneratorStore();
const { spec } = useGeneratorSpec(() => props.generator);

const aspectRatio = computed({
  get: () => props.generator.aspectRatio,
  set: (value: string) => store.update(props.generator.id, { aspectRatio: value }),
});
const resolution = computed({
  get: () => props.generator.resolution ?? spec.value.defaultResolution ?? "",
  set: (value: string) => store.update(props.generator.id, { resolution: value }),
});
const quality = computed({
  get: () => props.generator.quality ?? spec.value.defaultQuality ?? "",
  set: (value: string) => store.update(props.generator.id, { quality: value }),
});
const duration = computed({
  get: () => String(props.generator.durationSeconds),
  set: (value: string) => {
    const seconds = spec.value.durationsSeconds.find((candidate) => String(candidate) === value);
    if (seconds !== undefined) store.update(props.generator.id, { durationSeconds: seconds });
  },
});
const audioEnabled = computed(() => props.generator.audio ?? spec.value.defaultAudio ?? true);

const aspectRatios = computed(() => spec.value.aspectRatios.map((value) => ({ value, label: value })));
const resolutions = computed(() => spec.value.resolutions.map((value) => ({ value, label: value })));
const qualities = computed(() =>
  spec.value.qualities.map((value) => {
    const key = QUALITY_LABEL_KEYS[value];
    return { value, label: key ? t(key) : value };
  }),
);
const durations = computed(() =>
  spec.value.durationsSeconds.map((value) => ({ value: String(value), label: `${value}s` })),
);

function toggleAudio() {
  store.update(props.generator.id, { audio: !audioEnabled.value });
}

const PARAM_CHIP_CLASS =
  "h-6.5 w-auto min-w-0 shrink-0 gap-1 rounded-md border-transparent bg-surface-control/60 px-2 text-caption font-medium text-fg-secondary shadow-none tabular-nums hover:border-transparent hover:bg-surface-control hover:text-fg-primary";
</script>

<template>
  <UiSelect
    v-if="aspectRatios.length > 1"
    v-model="aspectRatio"
    data-generator-aspect-ratio
    :label="t('spaces.creation.generator.aspectRatio')"
    :options="aspectRatios"
    size="sm"
    :class="PARAM_CHIP_CLASS"
  />
  <UiSelect
    v-if="resolutions.length > 1"
    v-model="resolution"
    data-generator-resolution
    :label="t('spaces.creation.generator.resolution')"
    :options="resolutions"
    size="sm"
    :class="PARAM_CHIP_CLASS"
  />
  <UiSelect
    v-if="qualities.length > 1"
    v-model="quality"
    data-generator-quality
    :label="t('spaces.creation.generator.quality')"
    :options="qualities"
    size="sm"
    :class="PARAM_CHIP_CLASS"
  >
    <template #leading>
      <span class="shrink-0 font-normal text-fg-tertiary">{{ t("spaces.creation.generator.quality") }}</span>
    </template>
  </UiSelect>
  <UiSelect
    v-if="durations.length > 1"
    v-model="duration"
    data-generator-duration
    :label="t('spaces.creation.generator.duration')"
    :options="durations"
    size="sm"
    :class="PARAM_CHIP_CLASS"
  />
  <button
    v-if="spec.audioMode === 'optional'"
    type="button"
    data-generator-audio
    :aria-pressed="audioEnabled"
    :aria-label="
      audioEnabled ? t('spaces.creation.generator.audioOn') : t('spaces.creation.generator.audioOff')
    "
    class="inline-flex h-6.5 shrink-0 items-center gap-1 rounded-md px-2 text-caption font-medium transition-colors duration-100 ease-standard outline-none focus-visible:ring-1 focus-visible:ring-stroke-focus"
    :class="
      audioEnabled
        ? 'bg-surface-control/75 text-fg-primary hover:bg-surface-control'
        : 'bg-surface-control/35 text-fg-tertiary hover:bg-surface-control/70 hover:text-fg-secondary'
    "
    @click="toggleAudio"
  >
    <Volume2 v-if="audioEnabled" class="size-3 shrink-0 text-fg-secondary" :stroke-width="1.75" />
    <VolumeX v-else class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.75" />
    <span>{{
      audioEnabled ? t("spaces.creation.generator.audioOn") : t("spaces.creation.generator.audioOff")
    }}</span>
  </button>
</template>
