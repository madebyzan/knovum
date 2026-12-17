<script setup lang="ts">
import { AlertCircle, ArrowUpRight, Sparkles, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { DuplicateNodeMatch } from "../../../shared/contracts/generated/spaces/DuplicateNodeMatch";
import type { SuggestedDestination } from "../use-quick-capture-intelligence";

const props = defineProps<{
  duplicate: DuplicateNodeMatch | null;
  suggestion: SuggestedDestination | null;
  matching: boolean;
}>();

const emit = defineEmits<{
  openDuplicate: [spaceId: string, nodeId: string];
  acceptSuggestion: [];
  dismissSuggestion: [];
}>();

const { t } = useI18n();
const visible = computed(
  () => props.duplicate !== null || props.suggestion !== null || props.matching,
);
</script>

<template>
  <div
    class="qc-collapse px-4"
    :class="visible ? 'grid-rows-[1fr] pb-2.5 opacity-100' : 'pointer-events-none grid-rows-[0fr] pb-0 opacity-0'"
  >
    <div class="overflow-hidden">
      <div
        v-if="duplicate"
        data-testid="qc-duplicate-banner"
        class="flex h-8 min-w-0 items-center justify-between gap-2 rounded-md border border-stroke-warning/30 bg-surface-warning-subtle px-2.5 text-caption text-fg-warning"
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

      <div
        v-else-if="suggestion"
        class="group relative flex h-8 items-center gap-1.5 overflow-hidden rounded-md border border-stroke-accent/25 bg-surface-accent-subtle pl-2.5 pr-1.5 text-caption transition-colors duration-150 ease-standard hover:border-stroke-accent/45"
      >
        <button
          type="button"
          data-testid="qc-suggestion-pill"
          class="flex min-w-0 flex-1 items-center gap-1.5 text-left focus-visible:outline-none"
          @click="emit('acceptSuggestion')"
        >
          <Sparkles
            class="size-3.5 shrink-0 text-fg-accent"
            :class="matching ? 'animate-pulse' : ''"
          />
          <span class="shrink-0 font-medium text-fg-primary">
            {{ t("quickCapture.intelligence.suggestSpace", { space: suggestion.spaceTitle }) }}
          </span>
          <span
            v-if="suggestion.reasonTitle"
            class="truncate text-caption-sm text-fg-tertiary"
          >
            · {{ t("quickCapture.intelligence.matchedReason", { title: suggestion.reasonTitle }) }}
          </span>
        </button>

        <kbd
          class="pointer-events-none shrink-0 rounded border border-stroke-default bg-surface-raised px-1.5 py-[2px] font-mono text-[10px] leading-none text-fg-tertiary opacity-80 transition-opacity duration-150 group-hover:opacity-100"
        >
          Tab
        </kbd>

        <button
          type="button"
          :aria-label="t('quickCapture.intelligence.dismissSuggestion')"
          class="inline-flex size-5 shrink-0 items-center justify-center rounded text-fg-tertiary opacity-60 transition-all duration-150 ease-standard hover:bg-surface-control-pressed hover:text-fg-primary group-hover:opacity-100"
          @click.stop="emit('dismissSuggestion')"
        >
          <X class="size-3" />
        </button>

        <div
          v-if="matching"
          class="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] overflow-hidden opacity-60"
        >
          <div class="qc-shimmer-line h-full" />
        </div>
      </div>

      <div
        v-else-if="matching"
        data-testid="qc-matching-indicator"
        class="relative flex h-8 items-center gap-2 overflow-hidden rounded-md border border-stroke-default bg-surface-muted/80 px-2.5 text-caption text-fg-tertiary"
      >
        <Sparkles class="size-3.5 shrink-0 animate-pulse text-fg-accent/80" />
        <span class="truncate">{{ t("quickCapture.intelligence.matching") }}</span>
        <div class="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] overflow-hidden opacity-70">
          <div class="qc-shimmer-line h-full" />
        </div>
      </div>
    </div>
  </div>
</template>
