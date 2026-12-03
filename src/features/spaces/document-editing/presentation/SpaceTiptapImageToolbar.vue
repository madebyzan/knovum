<script setup lang="ts">
import { ImagePlus, Maximize2, Trash2 } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import SpaceTiptapImageLayoutIcon from "./SpaceTiptapImageLayoutIcon.vue";
import { IMAGE_WIDTH_PRESETS } from "./use-space-tiptap-image-resize";

withDefaults(
  defineProps<{
    visible: boolean;
    isEditable: boolean;
    activePreset: number;
    allowPreview?: boolean;
    mergeCount?: number;
  }>(),
  { allowPreview: true, mergeCount: 0 },
);

const emit = defineEmits<{
  preview: [];
  selectPreset: [fraction: number];
  toEditorial: [side: "left" | "right"];
  addBeside: [];
  mergeAdjacent: [];
  remove: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    contenteditable="false"
    class="space-image-toolbar pointer-events-none absolute -top-9.5 left-1/2 z-20 -translate-x-1/2 pb-2 opacity-0 transition-opacity duration-150 ease-standard group-hover:pointer-events-auto group-hover:opacity-100"
    :class="visible && 'pointer-events-auto opacity-100'"
  >
    <div
      class="inline-flex w-max items-center gap-0.5 rounded-lg border border-stroke-strong bg-surface-overlay p-0.5 whitespace-nowrap shadow-popover"
    >
      <template v-if="isEditable">
        <button
          v-for="[label, fraction] in IMAGE_WIDTH_PRESETS"
          :key="label"
          type="button"
          class="h-6 shrink-0 rounded-md px-1.5 text-caption-sm font-medium whitespace-nowrap tabular-nums transition-colors"
          :class="
            activePreset === fraction
              ? 'bg-surface-selected text-fg-primary'
              : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
          "
          @mousedown.prevent.stop
          @click.stop="emit('selectPreset', fraction)"
        >
          {{ label }}
        </button>

        <template v-if="allowPreview">
          <span class="mx-0.5 h-3.5 w-px shrink-0 bg-stroke-divider" />
          <button
            type="button"
            data-testid="image-editorial-left"
            :aria-label="t('spaces.richtext.image.group.mediaLeft')"
            :title="t('spaces.richtext.image.group.mediaLeft')"
            class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            @mousedown.prevent.stop
            @click.stop="emit('toEditorial', 'left')"
          >
            <SpaceTiptapImageLayoutIcon kind="media-left" class="size-3.5" />
          </button>
          <button
            type="button"
            data-testid="image-editorial-right"
            :aria-label="t('spaces.richtext.image.group.mediaRight')"
            :title="t('spaces.richtext.image.group.mediaRight')"
            class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            @mousedown.prevent.stop
            @click.stop="emit('toEditorial', 'right')"
          >
            <SpaceTiptapImageLayoutIcon kind="media-right" class="size-3.5" />
          </button>
          <button
            v-if="mergeCount >= 2"
            type="button"
            data-testid="image-merge-adjacent"
            :aria-label="t('spaces.richtext.image.group.mergeAdjacent', { count: mergeCount })"
            :title="t('spaces.richtext.image.group.mergeAdjacent', { count: mergeCount })"
            class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-surface-selected px-2 text-caption-sm font-medium whitespace-nowrap text-fg-accent transition-colors hover:bg-surface-control-hover"
            @mousedown.prevent.stop
            @click.stop="emit('mergeAdjacent')"
          >
            <SpaceTiptapImageLayoutIcon kind="merge" class="size-3.5 shrink-0" />
            <span>{{ t("spaces.richtext.image.group.mergeShort", { count: mergeCount }) }}</span>
          </button>
          <button
            type="button"
            data-testid="image-add-beside"
            :aria-label="t('spaces.richtext.image.group.addBeside')"
            :title="t('spaces.richtext.image.group.addBeside')"
            class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            @mousedown.prevent.stop
            @click.stop="emit('addBeside')"
          >
            <ImagePlus class="size-3.5" :stroke-width="1.65" />
          </button>
        </template>
        <span class="mx-0.5 h-3.5 w-px shrink-0 bg-stroke-divider" />
      </template>

      <button
        v-if="allowPreview"
        type="button"
        data-testid="image-preview"
        :aria-label="t('spaces.richtext.image.preview')"
        :title="t('spaces.richtext.image.preview')"
        class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        @mousedown.prevent.stop
        @click.stop="emit('preview')"
      >
        <Maximize2 class="size-3.5" :stroke-width="1.65" />
      </button>

      <button
        v-if="isEditable"
        type="button"
        data-testid="image-remove"
        :aria-label="t('common.delete')"
        :title="t('common.delete')"
        class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-red-500/12 hover:text-red-600 dark:hover:text-red-400"
        @mousedown.prevent.stop
        @click.stop="emit('remove')"
      >
        <Trash2 class="size-3.5" :stroke-width="1.6" />
      </button>
    </div>
  </div>
</template>
