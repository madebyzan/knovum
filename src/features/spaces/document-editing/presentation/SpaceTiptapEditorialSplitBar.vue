<script setup lang="ts">
import { ImagePlus, Maximize2, SplitSquareVertical, Trash2 } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import type {
  EditorialSplitAlign,
  EditorialSplitSide,
} from "../../../../shared/rich-content/markdown/editorial-split";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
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
    class="absolute top-2.5 right-2.5 z-20 transform-gpu transition-opacity duration-150 ease-standard [backface-visibility:hidden]"
    :class="
      visible
        ? 'pointer-events-auto opacity-100'
        : 'pointer-events-none opacity-0 group-hover/split:pointer-events-auto group-hover/split:opacity-100'
    "
  >
    <div
      class="inline-flex transform-gpu items-center gap-0.5 rounded-lg border border-white/12 bg-neutral-950/76 p-0.5 whitespace-nowrap text-white/90 shadow-lg backdrop-blur-md [backface-visibility:hidden]"
    >
      <UiTooltip :text="t('spaces.richtext.image.group.mediaLeft')" side="top">
        <button
          type="button"
          data-testid="editorial-split-left"
          :aria-label="t('spaces.richtext.image.group.mediaLeft')"
          class="grid size-6 shrink-0 place-items-center rounded-md transition-colors"
          :class="
            side === 'left' ? 'bg-white/20 text-white' : 'text-white/75 hover:bg-white/14 hover:text-white'
          "
          @mousedown.prevent.stop
          @click.stop="emit('setSide', 'left')"
        >
          <SpaceTiptapImageLayoutIcon kind="media-left" class="size-3.5" />
        </button>
      </UiTooltip>
      <UiTooltip :text="t('spaces.richtext.image.group.mediaRight')" side="top">
        <button
          type="button"
          data-testid="editorial-split-right"
          :aria-label="t('spaces.richtext.image.group.mediaRight')"
          class="grid size-6 shrink-0 place-items-center rounded-md transition-colors"
          :class="
            side === 'right' ? 'bg-white/20 text-white' : 'text-white/75 hover:bg-white/14 hover:text-white'
          "
          @mousedown.prevent.stop
          @click.stop="emit('setSide', 'right')"
        >
          <SpaceTiptapImageLayoutIcon kind="media-right" class="size-3.5" />
        </button>
      </UiTooltip>

      <span class="mx-0.5 h-3.5 w-px shrink-0 bg-white/16" />

      <UiTooltip :text="t('spaces.richtext.image.group.alignTop')" side="top">
        <button
          type="button"
          data-testid="editorial-split-align-top"
          :aria-label="t('spaces.richtext.image.group.alignTop')"
          class="grid size-6 shrink-0 place-items-center rounded-md transition-colors"
          :class="
            align === 'top' ? 'bg-white/20 text-white' : 'text-white/75 hover:bg-white/14 hover:text-white'
          "
          @mousedown.prevent.stop
          @click.stop="emit('setAlign', 'top')"
        >
          <SpaceTiptapImageLayoutIcon kind="align-top" class="size-3.5" />
        </button>
      </UiTooltip>
      <UiTooltip :text="t('spaces.richtext.image.group.alignCenter')" side="top">
        <button
          type="button"
          data-testid="editorial-split-align-center"
          :aria-label="t('spaces.richtext.image.group.alignCenter')"
          class="grid size-6 shrink-0 place-items-center rounded-md transition-colors"
          :class="
            align === 'center' ? 'bg-white/20 text-white' : 'text-white/75 hover:bg-white/14 hover:text-white'
          "
          @mousedown.prevent.stop
          @click.stop="emit('setAlign', 'center')"
        >
          <SpaceTiptapImageLayoutIcon kind="align-center" class="size-3.5" />
        </button>
      </UiTooltip>

      <span class="mx-0.5 h-3.5 w-px shrink-0 bg-white/16" />

      <UiTooltip :text="t('spaces.richtext.image.group.replaceImage')" side="top">
        <button
          type="button"
          data-testid="editorial-split-replace"
          :aria-label="t('spaces.richtext.image.group.replaceImage')"
          class="grid size-6 shrink-0 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
          @mousedown.prevent.stop
          @click.stop="emit('replaceImage')"
        >
          <ImagePlus class="pointer-events-none size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>
      <UiTooltip :text="t('spaces.richtext.image.preview')" side="top">
        <button
          type="button"
          data-testid="editorial-split-preview"
          :aria-label="t('spaces.richtext.image.preview')"
          class="grid size-6 shrink-0 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
          @mousedown.prevent.stop
          @click.stop="emit('preview')"
        >
          <Maximize2 class="pointer-events-none size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>
      <UiTooltip :text="t('spaces.richtext.image.group.unwrapSingle')" side="top">
        <button
          type="button"
          data-testid="editorial-split-unwrap"
          :aria-label="t('spaces.richtext.image.group.unwrapSingle')"
          class="grid size-6 shrink-0 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
          @mousedown.prevent.stop
          @click.stop="emit('unwrap')"
        >
          <SplitSquareVertical class="pointer-events-none size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>
      <UiTooltip :text="t('common.delete')" side="top">
        <button
          type="button"
          data-testid="editorial-split-remove"
          :aria-label="t('common.delete')"
          class="grid size-6 shrink-0 place-items-center rounded-md text-white/80 transition-colors hover:bg-red-500/80 hover:text-white"
          @mousedown.prevent.stop
          @click.stop="emit('remove')"
        >
          <Trash2 class="pointer-events-none size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>
    </div>
  </div>
</template>
