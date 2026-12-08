<script setup lang="ts">
import { ImagePlus, Maximize2, SplitSquareVertical, Trash2 } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import type {
  EditorialSplitAlign,
  EditorialSplitSide,
} from "../../../../shared/rich-content/editorial-split";
import SpaceTiptapImageLayoutIcon from "./SpaceTiptapImageLayoutIcon.vue";

defineProps<{
  side: EditorialSplitSide;
  align: EditorialSplitAlign;
  visible: boolean;
}>();

const emit = defineEmits<{
  setSide: [side: EditorialSplitSide];
  setAlign: [align: EditorialSplitAlign];
  replaceImage: [];
  preview: [];
  unwrap: [];
  remove: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    contenteditable="false"
    data-split-control
    data-testid="editorial-split-bar"
    class="absolute inset-x-0 -top-9.5 z-20 flex items-center justify-between gap-2 pb-2 transition-opacity duration-150 ease-standard"
    :class="
      visible
        ? 'pointer-events-auto opacity-100'
        : 'pointer-events-none opacity-0 group-hover/split:pointer-events-auto group-hover/split:opacity-100'
    "
  >
    <div
      class="inline-flex items-center gap-0.5 rounded-lg border border-stroke-strong bg-surface-overlay p-0.5 whitespace-nowrap shadow-popover"
    >
      <button
        type="button"
        data-testid="editorial-split-left"
        class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-caption-sm font-medium whitespace-nowrap transition-colors"
        :class="
          side === 'left'
            ? 'bg-surface-selected text-fg-primary'
            : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
        "
        @mousedown.prevent.stop
        @click.stop="emit('setSide', 'left')"
      >
        <SpaceTiptapImageLayoutIcon kind="media-left" class="size-3.5 shrink-0" />
        <span>{{ t("spaces.richtext.image.group.mediaLeft") }}</span>
      </button>
      <button
        type="button"
        data-testid="editorial-split-right"
        class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-caption-sm font-medium whitespace-nowrap transition-colors"
        :class="
          side === 'right'
            ? 'bg-surface-selected text-fg-primary'
            : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
        "
        @mousedown.prevent.stop
        @click.stop="emit('setSide', 'right')"
      >
        <SpaceTiptapImageLayoutIcon kind="media-right" class="size-3.5 shrink-0" />
        <span>{{ t("spaces.richtext.image.group.mediaRight") }}</span>
      </button>

      <span class="mx-0.5 h-3.5 w-px shrink-0 bg-stroke-divider" />

      <button
        type="button"
        data-testid="editorial-split-align-top"
        :title="t('spaces.richtext.image.group.alignTop')"
        :aria-label="t('spaces.richtext.image.group.alignTop')"
        class="grid size-6 shrink-0 place-items-center rounded-md transition-colors"
        :class="
          align === 'top'
            ? 'bg-surface-selected text-fg-primary'
            : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
        "
        @mousedown.prevent.stop
        @click.stop="emit('setAlign', 'top')"
      >
        <SpaceTiptapImageLayoutIcon kind="align-top" class="size-3.5" />
      </button>
      <button
        type="button"
        data-testid="editorial-split-align-center"
        :title="t('spaces.richtext.image.group.alignCenter')"
        :aria-label="t('spaces.richtext.image.group.alignCenter')"
        class="grid size-6 shrink-0 place-items-center rounded-md transition-colors"
        :class="
          align === 'center'
            ? 'bg-surface-selected text-fg-primary'
            : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
        "
        @mousedown.prevent.stop
        @click.stop="emit('setAlign', 'center')"
      >
        <SpaceTiptapImageLayoutIcon kind="align-center" class="size-3.5" />
      </button>
    </div>

    <div
      class="inline-flex items-center gap-0.5 rounded-lg border border-stroke-strong bg-surface-overlay p-0.5 whitespace-nowrap shadow-popover"
    >
      <button
        type="button"
        data-testid="editorial-split-replace"
        :title="t('spaces.richtext.image.group.replaceImage')"
        :aria-label="t('spaces.richtext.image.group.replaceImage')"
        class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        @mousedown.prevent.stop
        @click.stop="emit('replaceImage')"
      >
        <ImagePlus class="size-3.5" :stroke-width="1.65" />
      </button>
      <button
        type="button"
        data-testid="editorial-split-preview"
        :title="t('spaces.richtext.image.preview')"
        :aria-label="t('spaces.richtext.image.preview')"
        class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        @mousedown.prevent.stop
        @click.stop="emit('preview')"
      >
        <Maximize2 class="size-3.5" :stroke-width="1.65" />
      </button>
      <button
        type="button"
        data-testid="editorial-split-unwrap"
        :title="t('spaces.richtext.image.group.unwrapSingle')"
        :aria-label="t('spaces.richtext.image.group.unwrapSingle')"
        class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        @mousedown.prevent.stop
        @click.stop="emit('unwrap')"
      >
        <SplitSquareVertical class="size-3.5" :stroke-width="1.65" />
      </button>
      <button
        type="button"
        data-testid="editorial-split-remove"
        :title="t('common.delete')"
        :aria-label="t('common.delete')"
        class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-red-500/12 hover:text-red-600 dark:hover:text-red-400"
        @mousedown.prevent.stop
        @click.stop="emit('remove')"
      >
        <Trash2 class="size-3.5" :stroke-width="1.6" />
      </button>
    </div>
  </div>
</template>
