<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiKbd from "../../../../shared/ui/UiKbd.vue";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
import type { SemanticEngineStatus } from "../use-semantic-search";

const props = defineProps<{
  semanticStatus: SemanticEngineStatus;
  semanticPending: boolean;
  semanticFailed: boolean;
  canToggleScope: boolean;
}>();

const emit = defineEmits<{
  enableSemantic: [];
}>();

const { t } = useI18n();

const statusText = computed(() => {
  if (props.semanticStatus === "indexing") return t("spaces.search.semantic.indexing");
  if (props.semanticStatus === "preparing") return t("spaces.search.semantic.preparing");
  if (props.semanticFailed) return t("spaces.search.semantic.fallback");
  if (props.semanticPending) return t("spaces.search.semantic.searching");
  if (props.semanticStatus === "ready") return t("spaces.search.semantic.ready");
  if (props.semanticStatus === "disabled") return t("spaces.search.semantic.disabled");
  return t("spaces.search.semantic.unavailable");
});

const showSpinner = computed(
  () => props.semanticStatus === "preparing" || props.semanticStatus === "indexing" || props.semanticPending,
);
const canEnable = computed(
  () => props.semanticStatus === "unavailable" || props.semanticStatus === "disabled",
);
</script>

<template>
  <footer
    data-testid="search-status-footer"
    class="flex min-h-9 items-center justify-between gap-3 border-t border-stroke-divider bg-surface-panel/80 px-3.5 py-1.5 text-caption-sm text-fg-tertiary"
  >
    <div class="flex min-w-0 items-center gap-2">
      <UiSpinner v-if="showSpinner" size="sm" class="shrink-0 text-fg-tertiary" />
      <span
        v-else
        class="size-1.5 shrink-0 rounded-full"
        :class="
          semanticFailed
            ? 'bg-surface-warning-subtle ring-1 ring-stroke-warning'
            : semanticStatus === 'ready'
              ? 'bg-surface-success-subtle ring-1 ring-stroke-strong'
              : 'bg-surface-control'
        "
      />
      <span class="truncate">{{ statusText }}</span>
      <button
        v-if="canEnable"
        type="button"
        data-testid="search-footer-enable-semantic"
        class="shrink-0 font-medium text-fg-accent transition-colors duration-120 ease-standard hover:underline"
        @click="emit('enableSemantic')"
      >
        {{ t("spaces.search.semantic.enableAction") }}
      </button>
    </div>
    <div class="hidden shrink-0 items-center gap-3 sm:flex">
      <span v-if="canToggleScope" class="inline-flex items-center gap-1">
        <UiKbd shortcut="tab" />
        <span>{{ t("spaces.search.hints.switchScope") }}</span>
      </span>
      <span class="inline-flex items-center gap-1">
        <UiKbd shortcut="enter" />
        <span>{{ t("spaces.search.hints.open") }}</span>
      </span>
    </div>
  </footer>
</template>
