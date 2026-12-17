<script setup lang="ts">
import { AlertCircle, Search } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import type { SearchScope } from "../search-match";

defineProps<{
  variant: "idle" | "empty" | "error";
  scope: SearchScope;
  canEnableSemantic?: boolean | undefined;
}>();

const emit = defineEmits<{
  retry: [];
  enableSemantic: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    :data-testid="
      variant === 'error' ? 'search-error-state' : variant === 'empty' ? 'search-empty-state' : undefined
    "
    class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center"
  >
    <span
      class="grid size-9 place-items-center rounded-xl border"
      :class="
        variant === 'error'
          ? 'border-stroke-danger/30 bg-surface-danger-subtle text-fg-danger'
          : 'border-stroke-divider bg-surface-document text-fg-tertiary'
      "
    >
      <AlertCircle v-if="variant === 'error'" class="size-4" :stroke-width="1.5" />
      <Search v-else class="size-4" :stroke-width="1.5" />
    </span>
    <p class="max-w-60 text-caption" :class="variant === 'error' ? 'text-fg-danger' : 'text-fg-tertiary'">
      <template v-if="variant === 'error'">{{ t("spaces.search.failed") }}</template>
      <template v-else-if="variant === 'empty'">
        {{ scope === "space" ? t("spaces.search.find.noResults") : t("spaces.search.allSpaces.noResults") }}
      </template>
      <template v-else>
        {{ scope === "space" ? t("spaces.search.find.emptyHint") : t("spaces.search.allSpaces.hint") }}
      </template>
    </p>
    <UiButton v-if="variant === 'error'" size="sm" variant="secondary" @click="emit('retry')">
      {{ t("common.retry") }}
    </UiButton>
    <UiButton
      v-else-if="variant === 'empty' && canEnableSemantic"
      size="sm"
      variant="secondary"
      data-testid="search-empty-enable-semantic"
      @click="emit('enableSemantic')"
    >
      {{ t("spaces.search.semantic.enablePrompt") }}
    </UiButton>
  </div>
</template>
