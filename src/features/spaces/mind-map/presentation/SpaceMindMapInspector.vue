<script setup lang="ts">
import { ChevronRight, Crosshair, FileText, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { MarkdownCitations } from "../../../../shared/rich-content/markdown/renderer";
import UiMarkdown from "../../../../shared/rich-content/UiMarkdown.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import type { MarkmapNodeIndexEntry } from "../../model/mind-map/markmap-document";
import { SPACE_COMMAND_SHORTCUTS } from "../../model/space-command-shortcuts";

const props = defineProps<{
  entry: MarkmapNodeIndexEntry;
  bodyMarkdown: string;
  citations: MarkdownCitations;
}>();

const emit = defineEmits<{
  jumpToSection: [];
  focusNode: [];
  cite: [index: number];
  dismiss: [];
}>();

const { t } = useI18n();

const isLeafListItem = computed(
  () =>
    !props.entry.isRoot &&
    props.entry.node.type !== "heading" &&
    props.entry.notesCount === 0 &&
    props.entry.childCount === 0,
);
const canJumpToSection = computed(() => props.entry.nearestHeadingIndex !== undefined);
</script>

<template>
  <aside
    data-mind-map-overlay
    data-testid="mind-map-branch-inspector"
    :aria-label="entry.label"
    class="pointer-events-auto absolute top-3 right-3 z-20 flex max-h-[min(480px,calc(100%-84px))] w-[364px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-panel border border-stroke-default bg-surface-raised/96 shadow-panel backdrop-blur-md"
  >
    <header class="flex shrink-0 items-start gap-2 border-b border-stroke-divider px-4 py-3">
      <div class="min-w-0 flex-1">
        <div
          v-if="entry.breadcrumbs.length"
          class="mb-1 flex flex-wrap items-center gap-1 text-caption-sm text-fg-tertiary"
        >
          <template v-for="(crumb, index) in entry.breadcrumbs" :key="`${index}-${crumb}`">
            <ChevronRight v-if="index > 0" class="size-3 shrink-0 opacity-60" :stroke-width="1.6" />
            <span class="truncate">{{ crumb }}</span>
          </template>
        </div>
        <h3
          v-if="!isLeafListItem"
          class="text-title-sm leading-snug font-semibold break-words text-fg-primary select-text"
        >
          {{ entry.label }}
        </h3>
      </div>
      <UiIconButton
        size="sm"
        :label="t('common.close')"
        tooltip
        tooltip-side="left"
        class="-mt-0.5 -mr-1 shrink-0 text-fg-tertiary"
        @click="emit('dismiss')"
      >
        <X class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </header>

    <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <UiScrollEdgeFade surface="raised" top-class="h-3" bottom-class="h-5" />
      <div class="min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
        <UiMarkdown
          v-if="bodyMarkdown"
          :content="bodyMarkdown"
          :citations="citations"
          wiki-links="preview"
          class="text-body text-fg-primary"
          @cite="emit('cite', $event)"
        />
        <p v-else class="py-3 text-caption text-fg-tertiary">
          {{ t("spaces.mindMap.inspector.emptyBranch") }}
        </p>
      </div>
    </div>

    <footer
      class="flex shrink-0 items-center justify-between gap-2 border-t border-stroke-divider bg-surface-panel/70 px-3 py-2"
    >
      <UiIconButton
        size="sm"
        data-testid="mind-map-focus-node"
        :label="t('spaces.mindMap.actions.focusBranch')"
        :shortcut="SPACE_COMMAND_SHORTCUTS.zoomToSelection"
        tooltip
        tooltip-side="top"
        class="shrink-0"
        @click="emit('focusNode')"
      >
        <Crosshair class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiButton
        v-if="canJumpToSection"
        size="sm"
        variant="secondary"
        data-testid="mind-map-jump-doc"
        class="whitespace-nowrap"
        @click="emit('jumpToSection')"
      >
        <FileText class="size-3.5 shrink-0" :stroke-width="1.6" />
        <span>{{ t("spaces.mindMap.actions.jumpToSection") }}</span>
      </UiButton>
    </footer>
  </aside>
</template>
