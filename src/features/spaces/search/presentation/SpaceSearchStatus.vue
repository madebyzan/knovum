<script setup lang="ts">
import { Sparkles } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
import type { SemanticEngineStatus } from "../use-semantic-search";

const props = defineProps<{
  semanticStatus: SemanticEngineStatus;
  semanticPending: boolean;
  semanticFailed: boolean;
  canToggleScope: boolean;
}>();

const emit = defineEmits<{ enableSemantic: [] }>();
const { t } = useI18n();

const showEnableTrigger = computed(
  () => props.semanticStatus === "unavailable" || props.semanticStatus === "disabled",
);
const showSpinner = computed(
  () => props.semanticPending || props.semanticStatus === "preparing" || props.semanticStatus === "indexing",
);
const statusText = computed(() => {
  if (props.semanticFailed) return t("spaces.search.semantic.fallback");
  if (props.semanticStatus === "preparing") return t("spaces.search.semantic.preparing");
  if (props.semanticStatus === "indexing") return t("spaces.search.semantic.indexing");
  if (props.semanticStatus === "unavailable") return t("spaces.search.semantic.unavailable");
  if (props.semanticStatus === "disabled") return t("spaces.search.semantic.disabled");
  if (props.semanticPending) return t("spaces.search.semantic.searching");
  return t("spaces.search.semantic.ready");
});
</script>

<template>
  <div
    class="flex flex-wrap items-center justify-between gap-2 border-t border-stroke-divider bg-surface-muted/40 px-4 py-2 text-caption-sm text-fg-tertiary"
  >
    <div class="flex min-w-0 items-center gap-2">
      <span class="inline-flex min-w-0 items-center gap-1.5">
        <UiSpinner v-if="showSpinner" size="sm" />
        <span
          v-else
          class="size-1.5 shrink-0 rounded-full"
          :class="semanticFailed || showEnableTrigger ? 'bg-fg-tertiary/60' : 'bg-status-success'"
        />
        <span class="truncate">{{ statusText }}</span>
      </span>
      <button
        v-if="showEnableTrigger"
        type="button"
        data-testid="search-footer-enable-semantic"
        class="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-caption-sm font-medium text-fg-accent transition-colors duration-100 ease-standard hover:bg-surface-accent-subtle"
        @mousedown.prevent
        @click="emit('enableSemantic')"
      >
        <Sparkles class="size-3 shrink-0" />
        <span>{{ t("spaces.search.semantic.enableAction") }}</span>
      </button>
    </div>

    <div class="flex shrink-0 items-center gap-3">
      <span v-if="canToggleScope" class="inline-flex items-center gap-1">
        <kbd class="font-mono text-caption-sm text-fg-secondary">⇥</kbd>
        <span>{{ t("spaces.search.hints.switchScope") }}</span>
      </span>
      <span class="inline-flex items-center gap-1">
        <kbd class="font-mono text-caption-sm text-fg-secondary">↵</kbd>
        <span>{{ t("spaces.search.hints.open") }}</span>
      </span>
      <span class="inline-flex items-center gap-1">
        <kbd class="font-mono text-caption-sm text-fg-secondary">Esc</kbd>
        <span>{{ t("common.close") }}</span>
      </span>
    </div>
  </div>
</template>
