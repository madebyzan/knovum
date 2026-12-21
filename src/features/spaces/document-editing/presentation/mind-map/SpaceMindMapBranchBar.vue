<script setup lang="ts">
import { ArrowUpRight, Crosshair, FileText, StickyNote, X } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import type { MarkmapNodeIndexEntry } from "../../../model/mind-map/markmap-document";

defineProps<{
  entry: MarkmapNodeIndexEntry;
  extracting: boolean;
}>();

const emit = defineEmits<{
  openNotes: [];
  openInDocument: [];
  extractToCanvas: [];
  focusNode: [];
  dismiss: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    data-testid="mind-map-branch-bar"
    class="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex max-w-[min(620px,calc(100%-24px))] -translate-x-1/2 items-center gap-1 rounded-panel border border-stroke-default bg-surface-raised/96 px-2.5 py-1.5 shadow-popover backdrop-blur-md"
  >
    <span class="max-w-44 truncate px-1.5 text-caption font-medium text-fg-primary" :title="entry.label">
      {{ entry.label }}
    </span>
    <span aria-hidden="true" class="mx-0.5 h-3.5 w-px shrink-0 bg-stroke-divider" />

    <UiButton
      v-if="entry.notesCount > 0"
      size="sm"
      variant="ghost"
      data-testid="mind-map-open-notes"
      @click="emit('openNotes')"
    >
      <StickyNote class="size-3.5" :stroke-width="1.6" />
      {{ t("spaces.mindMap.actions.viewNotes") }}
    </UiButton>
    <UiButton size="sm" variant="ghost" data-testid="mind-map-jump-doc" @click="emit('openInDocument')">
      <FileText class="size-3.5" :stroke-width="1.6" />
      {{ t("spaces.mindMap.actions.openInDocument") }}
    </UiButton>
    <UiButton
      v-if="!entry.isRoot"
      size="sm"
      variant="ghost"
      data-testid="mind-map-extract-branch"
      :disabled="extracting"
      @click="emit('extractToCanvas')"
    >
      <ArrowUpRight class="size-3.5" :stroke-width="1.6" />
      {{ t("spaces.mindMap.actions.extractBranch") }}
    </UiButton>
    <UiIconButton
      size="sm"
      data-testid="mind-map-focus-node"
      :label="t('spaces.mindMap.actions.focusBranch')"
      tooltip
      tooltip-side="top"
      @click="emit('focusNode')"
    >
      <Crosshair class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
    <UiIconButton
      size="sm"
      :label="t('common.close')"
      tooltip
      tooltip-side="top"
      class="text-fg-tertiary"
      @click="emit('dismiss')"
    >
      <X class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
  </div>
</template>
