<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { ImageModelSpec } from "../../../../../shared/contracts/generated/ImageModelSpec";
import type { VideoInputMode } from "../../../../../shared/contracts/generated/VideoInputMode";
import type { VideoModelSpec } from "../../../../../shared/contracts/generated/VideoModelSpec";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";
import type { CanvasGenerator } from "../canvas-generator";
import { GENERATOR_KINDS } from "../generator-kinds";
import { useCanvasGeneratorStore } from "../generator-store";

/** Model-scoped output settings; unsupported values remain visible until the person changes them. */
const props = defineProps<{
  generator: CanvasGenerator;
  imageSpec: ImageModelSpec | null;
  imageReferenceCount: number;
  videoSpec: VideoModelSpec | null;
  videoInputModes: readonly VideoInputMode[];
}>();
const { t } = useI18n();
const store = useCanvasGeneratorStore();
const kind = computed(() => GENERATOR_KINDS[props.generator.kind]);
const isVideo = computed(() => props.generator.kind === "video");

const aspectRatio = computed({
  get: () => props.generator.aspectRatio,
  set: (value: string) => store.update(props.generator.id, { aspectRatio: value }),
});
const duration = computed({
  get: () => String(props.generator.durationSeconds),
  set: (value: string) => {
    const seconds = durations.value.find((candidate) => String(candidate) === value);
    if (seconds !== undefined) store.update(props.generator.id, { durationSeconds: seconds });
  },
});
const videoMode = computed({
  get: () =>
    props.videoInputModes.includes(props.generator.videoInputMode)
      ? props.generator.videoInputMode
      : "",
  set: (value: string) => {
    if (props.videoInputModes.includes(value as VideoInputMode)) {
      store.update(props.generator.id, { videoInputMode: value as VideoInputMode });
    }
  },
});
const aspectRatios = computed(() => {
  if (isVideo.value && props.videoSpec) {
    return props.videoSpec.aspectRatios.map((value) => ({ value, label: value }));
  }
  if (isVideo.value && !props.videoInputModes.length) return [];
  if (props.generator.kind === "image" && props.imageReferenceCount > 0) return [];
  if (props.generator.kind === "image" && props.imageSpec?.aspectRatios.length) {
    return props.imageSpec.aspectRatios.map((value) => ({ value, label: value }));
  }
  return kind.value.aspectRatios.map((value) => ({ value, label: value }));
});
const durations = computed(() => {
  if (isVideo.value && props.videoSpec) return props.videoSpec.supportedDurationsSeconds;
  if (isVideo.value && !props.videoInputModes.length) return [];
  return kind.value.durations;
});
const durationOptions = computed(() =>
  durations.value.map((value) => ({ value: String(value), label: `${value}s` })),
);
const videoModeOptions = computed(() =>
  props.videoInputModes.map((value) => ({
    value,
    label: t(`spaces.creation.generator.videoModes.${value}`),
  })),
);
const currentDurationSupported = computed(() =>
  durations.value.includes(props.generator.durationSeconds),
);
const currentAspectSupported = computed(() =>
  !aspectRatios.value.length ||
  aspectRatios.value.some(({ value }) => value === props.generator.aspectRatio),
);
const currentModeSupported = computed(() =>
  props.videoInputModes.includes(props.generator.videoInputMode),
);
</script>

<template>
  <UiSelect
    v-if="isVideo && videoModeOptions.length && (videoModeOptions.length > 1 || !currentModeSupported)"
    v-model="videoMode"
    :label="t('spaces.creation.generator.videoMode')"
    :options="videoModeOptions"
    :placeholder="t('spaces.creation.generator.videoMode')"
    size="sm"
    width="compact"
    class="border-transparent bg-transparent shadow-none hover:bg-surface-control-hover"
  />
  <UiSelect
    v-if="aspectRatios.length > 1 || !currentAspectSupported"
    v-model="aspectRatio"
    :label="t('spaces.creation.generator.aspectRatio')"
    :options="aspectRatios"
    size="sm"
    width="compact"
    class="border-transparent bg-transparent shadow-none hover:bg-surface-control-hover"
  />
  <UiSelect
    v-if="durationOptions.length && (durationOptions.length > 1 || !currentDurationSupported)"
    v-model="duration"
    :label="t('spaces.creation.generator.duration')"
    :options="durationOptions"
    size="sm"
    width="compact"
    class="border-transparent bg-transparent shadow-none hover:bg-surface-control-hover"
  />
</template>
