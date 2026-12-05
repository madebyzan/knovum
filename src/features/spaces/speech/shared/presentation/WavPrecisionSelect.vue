<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { WavPrecision } from "../../../../../shared/contracts/generated/spaces/WavPrecision";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";

defineProps<{ disabled?: boolean }>();
const model = defineModel<WavPrecision>({ required: true });
const { t } = useI18n();
const WAV_PRECISION_OPTIONS = [
  { value: "pcm16", label: "16-bit PCM" },
  { value: "pcm24", label: "24-bit PCM" },
  { value: "float32", label: "32-bit float" },
] as const;
</script>

<template>
  <label class="block min-w-0 space-y-1 text-caption text-fg-secondary">
    <span>{{ t("spaces.speech.audiobook.wavPrecision") }}</span>
    <UiSelect
      v-model="model"
      size="sm"
      :label="t('spaces.speech.audiobook.wavPrecision')"
      :options="WAV_PRECISION_OPTIONS"
      :disabled
    />
  </label>
</template>
