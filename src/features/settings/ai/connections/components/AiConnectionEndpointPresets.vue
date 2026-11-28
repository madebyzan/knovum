<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { ProviderEndpointPreset } from "../../../../../shared/contracts/generated/ProviderEndpointPreset";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";

const props = defineProps<{
  presets: readonly ProviderEndpointPreset[];
  baseUrl: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{ select: [baseUrl: string] }>();
const { t } = useI18n();

function normalizeUrl(url: string) {
  return url.trim().replace(/\/+$/, "");
}

const activePreset = computed(() => {
  const current = normalizeUrl(props.baseUrl);
  return props.presets.find((preset) => normalizeUrl(preset.baseUrl) === current);
});

const selectOptions = computed(() =>
  props.presets.map((preset) => ({ value: preset.baseUrl, label: preset.label })),
);
</script>

<template>
  <div v-if="presets.length > 1" class="grid gap-1.5 text-caption font-medium text-fg-secondary">
    <span>{{ t("settings.ai.connections.endpointPreset") }}</span>
    <div
      v-if="presets.length <= 3"
      role="group"
      :aria-label="t('settings.ai.connections.endpointPreset')"
      class="rounded-control inline-flex flex-wrap gap-0.5 border border-stroke-default bg-surface-control p-0.5"
    >
      <button
        v-for="preset in presets"
        :key="preset.id"
        type="button"
        :disabled="disabled"
        :aria-pressed="activePreset?.id === preset.id"
        class="flex-1 rounded-sm px-2.5 py-1 text-caption font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-stroke-focus disabled:cursor-not-allowed disabled:opacity-60"
        :class="
          activePreset?.id === preset.id
            ? 'bg-surface-raised text-fg-primary shadow-xs'
            : 'text-fg-secondary hover:text-fg-primary'
        "
        @click="emit('select', preset.baseUrl)"
      >
        {{ preset.label }}
      </button>
    </div>
    <UiSelect
      v-else
      :model-value="activePreset?.baseUrl ?? ''"
      :label="t('settings.ai.connections.endpointPreset')"
      :placeholder="t('settings.ai.connections.customEndpoint')"
      :options="selectOptions"
      :disabled="disabled"
      @update:model-value="emit('select', $event)"
    />
  </div>
</template>
