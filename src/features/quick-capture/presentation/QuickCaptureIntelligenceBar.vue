<script setup lang="ts">
import { AlertCircle, ArrowUpRight, Sparkles } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import type { DuplicateNodeMatch } from "../../../shared/contracts/generated/spaces/DuplicateNodeMatch";
import type { SuggestedDestination } from "../use-quick-capture-intelligence";

defineProps<{
  duplicate: DuplicateNodeMatch | null;
  suggestion: SuggestedDestination | null;
}>();

const emit = defineEmits<{
  openDuplicate: [spaceId: string, nodeId: string];
  acceptSuggestion: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div v-if="duplicate || suggestion" class="flex flex-wrap items-center gap-2 px-4 pb-2">
    <div
      v-if="duplicate"
      data-testid="qc-duplicate-banner"
      class="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-stroke-default bg-surface-warning-subtle px-2.5 py-1.5 text-caption text-fg-warning"
    >
      <span class="flex min-w-0 items-center gap-1.5">
        <AlertCircle class="size-3.5 shrink-0" />
        <span class="truncate">
          {{ t("quickCapture.intelligence.duplicateIn", { space: duplicate.spaceTitle }) }}
        </span>
      </span>
      <button
        type="button"
        class="inline-flex shrink-0 items-center gap-0.5 font-medium underline-offset-2 hover:underline"
        @click="emit('openDuplicate', duplicate.spaceId, duplicate.nodeId)"
      >
        {{ t("quickCapture.actions.openExisting") }}
        <ArrowUpRight class="size-3" />
      </button>
    </div>

    <button
      v-if="suggestion && !duplicate"
      type="button"
      data-testid="qc-suggestion-pill"
      class="flex min-w-0 items-center gap-1.5 rounded-lg border border-stroke-default bg-surface-muted px-2.5 py-1.5 text-caption text-fg-secondary transition-colors hover:border-stroke-default-hover hover:text-fg-primary"
      @click="emit('acceptSuggestion')"
    >
      <Sparkles class="size-3.5 shrink-0 text-fg-accent" />
      <span class="truncate">
        {{ t("quickCapture.intelligence.suggestSpace", { space: suggestion.spaceTitle }) }}
      </span>
      <kbd class="ml-1 rounded border border-stroke-default bg-surface-panel px-1 py-0.5 font-mono text-[10px] text-fg-tertiary">
        Tab
      </kbd>
    </button>
  </div>
</template>
