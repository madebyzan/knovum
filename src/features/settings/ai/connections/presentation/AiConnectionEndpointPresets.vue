<script setup lang="ts">
import { withoutTrailingSlash } from "ufo";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { ProviderEndpointPreset } from "../../../../../shared/contracts/generated/ai/ProviderEndpointPreset";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";

const props = defineProps<{
  presets: readonly ProviderEndpointPreset[];
  baseUrl: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{ select: [baseUrl: string] }>();
const { t } = useI18n();

const activePreset = computed(() => {
  const trimmed = props.baseUrl.trim();
  if (!trimmed) return undefined;
  const current = withoutTrailingSlash(trimmed);
  return props.presets.find((preset) => withoutTrailingSlash(preset.baseUrl.trim()) === current);
});
const options = computed(() => props.presets.map((preset) => ({ value: preset.id, label: preset.label })));
const selected = computed({
  get: () => activePreset.value?.id ?? "",
  set: (id: string) => {
    const preset = props.presets.find((item) => item.id === id);
    if (preset) emit("select", preset.baseUrl);
  },
});
</script>

<template>
  <div v-if="presets.length > 1" class="grid min-w-0 gap-1 text-caption text-fg-secondary">
    <span>{{ t("settings.ai.connections.endpointPreset") }}</span>
    <UiSelect
      v-model="selected"
      :label="t('settings.ai.connections.endpointPreset')"
      :placeholder="t('settings.ai.connections.customEndpoint')"
      :options="options"
      :disabled="disabled"
    />
  </div>
</template>
