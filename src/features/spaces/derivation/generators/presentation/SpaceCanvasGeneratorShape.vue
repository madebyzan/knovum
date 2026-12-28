<script setup lang="ts">
import { Volume2, VolumeX } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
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
 * The output's shape: frame, resolution, quality, duration and audio toggle. Every control is
 * driven strictly by the chosen model's published spec — a control with one value or unsupported
 * by the chosen model/Agent stays out of the way.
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

const GHOST_SELECT_CLASS =
  "w-auto min-w-0 shrink-0 gap-1 border-transparent bg-transparent px-2 text-fg-secondary shadow-none hover:border-transparent hover:bg-surface-control-hover hover:text-fg-primary";
</script>

<template>
  <UiSelect
    v-if="aspectRatios.length > 1"
    v-model="aspectRatio"
    data-generator-aspect-ratio
    :label="t('spaces.creation.generator.aspectRatio')"
    :options="aspectRatios"
    size="sm"
    :class="GHOST_SELECT_CLASS"
  />
  <UiSelect
    v-if="resolutions.length > 1"
    v-model="resolution"
    data-generator-resolution
    :label="t('spaces.creation.generator.resolution')"
    :options="resolutions"
    size="sm"
    :class="GHOST_SELECT_CLASS"
  />
  <UiSelect
    v-if="qualities.length > 1"
    v-model="quality"
    data-generator-quality
    :label="t('spaces.creation.generator.quality')"
    :options="qualities"
    size="sm"
    :class="GHOST_SELECT_CLASS"
  />
  <UiSelect
    v-if="durations.length > 1"
    v-model="duration"
    data-generator-duration
    :label="t('spaces.creation.generator.duration')"
    :options="durations"
    size="sm"
    :class="GHOST_SELECT_CLASS"
  />
  <UiIconButton
    v-if="spec.audioMode === 'optional'"
    data-generator-audio
    :label="audioEnabled ? t('spaces.creation.generator.audioOn') : t('spaces.creation.generator.audioOff')"
    :active="audioEnabled"
    tooltip
    size="sm"
    :class="audioEnabled ? 'text-fg-primary' : 'text-fg-tertiary'"
    @click="toggleAudio"
  >
    <Volume2 v-if="audioEnabled" class="size-3.5" :stroke-width="1.8" />
    <VolumeX v-else class="size-3.5" :stroke-width="1.8" />
  </UiIconButton>
</template>
