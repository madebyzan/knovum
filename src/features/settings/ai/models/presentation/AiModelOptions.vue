<script setup lang="ts">
import { Check } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import type { ProviderModelOption } from "../../../../../shared/contracts/generated/ai/ProviderModelOption";
import UiSpinner from "../../../../../shared/ui/UiSpinner.vue";

const props = defineProps<{
  options: readonly ProviderModelOption[];
  total: number;
  loading: boolean;
  selectedId: string;
}>();
const emit = defineEmits<{ choose: [option: ProviderModelOption] }>();
const { t } = useI18n();
</script>

<template>
  <div
    v-if="loading && !options.length"
    class="flex items-center justify-center gap-2 px-3 py-3 text-caption text-fg-secondary"
    role="status"
  >
    <UiSpinner size="sm" />
    <span>{{ t("settings.ai.models.fetchingModels") }}</span>
  </div>
  <p v-else-if="!options.length" class="px-2.5 py-2 text-caption text-fg-secondary">
    {{ props.total ? t("settings.ai.models.noMatchingModels") : t("settings.ai.models.noModelsFound") }}
  </p>
  <template v-else>
    <button
      v-for="option in options"
      :key="option.id"
      type="button"
      class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-surface-control-hover focus-visible:bg-surface-control-hover focus-visible:outline-none"
      @click="emit('choose', option)"
    >
      <span class="min-w-0 flex-1">
        <span class="block truncate text-caption font-medium text-fg-primary">{{ option.id }}</span>
        <span v-if="option.displayName" class="block truncate text-caption-sm text-fg-tertiary">
          {{ option.displayName }}
        </span>
      </span>
      <Check
        v-if="option.id === selectedId"
        class="size-3.5 shrink-0 text-fg-accent"
        :stroke-width="2.2"
        aria-hidden="true"
      />
    </button>
  </template>
</template>
