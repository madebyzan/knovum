<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { VideoInputMode } from "../../../../../shared/contracts/generated/ai/VideoInputMode";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";
import type { CanvasGenerator } from "../canvas-generator";
import { useCanvasGeneratorStore } from "../generator-store";
import { VIDEO_INPUT_MODE_LABELS } from "./input-mode-label";
import { useGeneratorSpec } from "./use-generator-spec";

/**
 * What the chosen model generates the video from. Each mode is a distinct request, so the choice
 * is the person's and only the modes that model publishes are offered: one it does not publish is
 * absent, never disabled behind an explanation, and never taken back once chosen.
 */
const props = defineProps<{ generator: CanvasGenerator }>();
const { t } = useI18n();
const store = useCanvasGeneratorStore();
const { spec } = useGeneratorSpec(() => props.generator);

const inputMode = computed({
  get: () => props.generator.inputMode,
  set: (value: VideoInputMode) => store.update(props.generator.id, { inputMode: value }),
});
const modes = computed(() =>
  spec.value.inputModes.map((value) => ({ value, label: t(VIDEO_INPUT_MODE_LABELS[value]) })),
);
</script>

<template>
  <UiSelect
    v-if="modes.length"
    v-model="inputMode"
    data-generator-input-mode
    :label="t('spaces.creation.generator.inputMode')"
    :options="modes"
    size="sm"
    class="h-6.5 w-auto max-w-40 min-w-0 shrink-0 gap-1 rounded-md border-transparent bg-surface-control/60 px-2 text-caption font-medium text-fg-secondary shadow-none hover:border-transparent hover:bg-surface-control hover:text-fg-primary"
  />
</template>
