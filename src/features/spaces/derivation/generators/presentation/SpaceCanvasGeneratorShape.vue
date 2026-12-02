<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiSelect from "../../../../../shared/ui/UiSelect.vue";
import type { CanvasGenerator } from "../canvas-generator";
import { useCanvasGeneratorStore } from "../generator-store";
import { useGeneratorSpec } from "./use-generator-spec";

/**
 * The output's shape: its frame and, for motion, its length. Both are the chosen model's own — the
 * frames and lengths it publishes — so a control that offers one value offers no choice and stays
 * out of the way, and a model that takes its frame from the picture it is given offers none.
 */
const props = defineProps<{ generator: CanvasGenerator }>();
const { t } = useI18n();
const store = useCanvasGeneratorStore();
const { spec } = useGeneratorSpec(() => props.generator);

const aspectRatio = computed({
  get: () => props.generator.aspectRatio,
  set: (value: string) => store.update(props.generator.id, { aspectRatio: value }),
});
const duration = computed({
  get: () => String(props.generator.durationSeconds),
  set: (value: string) => {
    const seconds = spec.value.durationsSeconds.find((candidate) => String(candidate) === value);
    if (seconds !== undefined) store.update(props.generator.id, { durationSeconds: seconds });
  },
});
const aspectRatios = computed(() => spec.value.aspectRatios.map((value) => ({ value, label: value })));
const durations = computed(() =>
  spec.value.durationsSeconds.map((value) => ({ value: String(value), label: `${value}s` })),
);
</script>

<template>
  <UiSelect
    v-if="aspectRatios.length > 1"
    v-model="aspectRatio"
    data-generator-aspect-ratio
    :label="t('spaces.creation.generator.aspectRatio')"
    :options="aspectRatios"
    size="sm"
    class="w-auto min-w-0 shrink-0 gap-1 border-transparent bg-transparent px-2 text-fg-secondary shadow-none hover:border-transparent hover:bg-surface-control-hover hover:text-fg-primary"
  />
  <UiSelect
    v-if="durations.length > 1"
    v-model="duration"
    data-generator-duration
    :label="t('spaces.creation.generator.duration')"
    :options="durations"
    size="sm"
    class="w-auto min-w-0 shrink-0 gap-1 border-transparent bg-transparent px-2 text-fg-secondary shadow-none hover:border-transparent hover:bg-surface-control-hover hover:text-fg-primary"
  />
</template>
