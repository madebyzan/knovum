<script setup lang="ts">
import { ArrowUpRight, CornerDownRight, FileText, Plus, Trash2 } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import type { MindMapLayoutNode } from "../../../model/mind-map/mind-map-document";

defineProps<{
  node: MindMapLayoutNode;
  readOnly: boolean;
  extracting: boolean;
}>();

const emit = defineEmits<{
  insertChild: [];
  insertSibling: [];
  openInDocument: [];
  extractToCanvas: [];
  remove: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    data-mind-map-chrome
    data-testid="mind-map-branch-peek"
    class="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex max-w-[min(560px,calc(100%-24px))] -translate-x-1/2 flex-col gap-1.5 rounded-panel border border-stroke-default bg-surface-raised/96 px-3 py-2 shadow-popover backdrop-blur-md"
  >
    <div v-if="node.branch?.bodyExcerpt" class="flex items-start justify-between gap-3">
      <p class="line-clamp-2 text-caption text-fg-secondary">
        {{ node.branch.bodyExcerpt }}
      </p>
      <span
        v-if="node.branch.staleCitationCount > 0"
        class="shrink-0 rounded-full bg-surface-warning-subtle px-2 py-0.5 text-caption-sm font-medium text-fg-warning tabular-nums"
      >
        {{
          t(
            "spaces.mindMap.badges.stale",
            { count: node.branch.staleCitationCount },
            node.branch.staleCitationCount,
          )
        }}
      </span>
      <span
        v-else-if="node.branch.citationIndices.length > 0"
        class="shrink-0 rounded-full bg-surface-accent-subtle px-2 py-0.5 text-caption-sm font-medium text-fg-accent tabular-nums"
      >
        {{
          t(
            "spaces.mindMap.badges.citations",
            { count: node.branch.citationIndices.length },
            node.branch.citationIndices.length,
          )
        }}
      </span>
    </div>

    <div class="flex flex-wrap items-center gap-1">
      <UiButton
        v-if="!readOnly"
        size="sm"
        variant="ghost"
        data-testid="mind-map-add-child"
        @click="emit('insertChild')"
      >
        <CornerDownRight class="size-3.5" :stroke-width="1.6" />
        {{ t("spaces.mindMap.actions.addChild") }}
      </UiButton>
      <UiButton
        v-if="!readOnly && node.depth > 0"
        size="sm"
        variant="ghost"
        data-testid="mind-map-add-sibling"
        @click="emit('insertSibling')"
      >
        <Plus class="size-3.5" :stroke-width="1.6" />
        {{ t("spaces.mindMap.actions.addSibling") }}
      </UiButton>
      <UiButton size="sm" variant="ghost" data-testid="mind-map-jump-doc" @click="emit('openInDocument')">
        <FileText class="size-3.5" :stroke-width="1.6" />
        {{ t("spaces.mindMap.actions.openInDocument") }}
      </UiButton>
      <UiButton
        v-if="node.depth > 0"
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
        v-if="!readOnly && node.depth > 0"
        size="sm"
        data-testid="mind-map-delete-branch"
        :label="t('common.delete')"
        tooltip
        tooltip-side="top"
        class="ml-auto text-fg-tertiary hover:text-fg-danger"
        @click="emit('remove')"
      >
        <Trash2 class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </div>
  </div>
</template>
