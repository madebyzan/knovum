<script setup lang="ts">
import { ImagePlus, Maximize2, Trash2 } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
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
    class="space-image-toolbar pointer-events-none absolute top-2.5 right-2.5 z-20 transform-gpu opacity-0 transition-opacity duration-150 ease-standard [backface-visibility:hidden] group-hover:pointer-events-auto group-hover:opacity-100"
    :class="visible && 'pointer-events-auto opacity-100'"
  >
    <div
      class="inline-flex w-max transform-gpu items-center gap-0.5 rounded-lg border border-white/12 bg-neutral-950/76 p-0.5 whitespace-nowrap text-white/90 shadow-lg backdrop-blur-md [backface-visibility:hidden]"
    >
      <template v-if="isEditable">
        <button
          v-for="[label, fraction] in IMAGE_WIDTH_PRESETS"
          :key="label"
          type="button"
          class="h-6 shrink-0 rounded-md px-1.5 text-caption-sm font-medium whitespace-nowrap tabular-nums transition-colors"
          :class="
            activePreset === fraction
              ? 'bg-white/20 text-white'
              : 'text-white/75 hover:bg-white/14 hover:text-white'
          "
          @mousedown.prevent.stop
          @click.stop="emit('selectPreset', fraction)"
        >
          {{ label }}
        </button>

        <template v-if="allowPreview">
          <span class="mx-0.5 h-3.5 w-px shrink-0 bg-white/16" />
          <UiTooltip :text="t('spaces.richtext.image.group.mediaLeft')" side="top">
            <button
              type="button"
              data-testid="image-editorial-left"
              :aria-label="t('spaces.richtext.image.group.mediaLeft')"
              class="grid size-6 shrink-0 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
              @mousedown.prevent.stop
              @click.stop="emit('toEditorial', 'left')"
            >
              <SpaceTiptapImageLayoutIcon kind="media-left" class="size-3.5" />
            </button>
          </UiTooltip>
          <UiTooltip :text="t('spaces.richtext.image.group.mediaRight')" side="top">
            <button
              type="button"
              data-testid="image-editorial-right"
              :aria-label="t('spaces.richtext.image.group.mediaRight')"
              class="grid size-6 shrink-0 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
              @mousedown.prevent.stop
              @click.stop="emit('toEditorial', 'right')"
            >
              <SpaceTiptapImageLayoutIcon kind="media-right" class="size-3.5" />
            </button>
          </UiTooltip>
          <UiTooltip
            v-if="mergeCount >= 2"
            :text="t('spaces.richtext.image.group.mergeAdjacent', { count: mergeCount })"
            side="top"
          >
            <button
              type="button"
              data-testid="image-merge-adjacent"
              :aria-label="t('spaces.richtext.image.group.mergeAdjacent', { count: mergeCount })"
              class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-white/18 px-2 text-caption-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-white/26"
              @mousedown.prevent.stop
              @click.stop="emit('mergeAdjacent')"
            >
              <SpaceTiptapImageLayoutIcon kind="merge" class="size-3.5 shrink-0" />
              <span>{{ t("spaces.richtext.image.group.mergeShort", { count: mergeCount }) }}</span>
            </button>
          </UiTooltip>
          <UiTooltip :text="t('spaces.richtext.image.group.addBeside')" side="top">
            <button
              type="button"
              data-testid="image-add-beside"
              :aria-label="t('spaces.richtext.image.group.addBeside')"
              class="grid size-6 shrink-0 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
              @mousedown.prevent.stop
              @click.stop="emit('addBeside')"
            >
              <ImagePlus class="pointer-events-none size-3.5" :stroke-width="1.6" />
            </button>
          </UiTooltip>
        </template>
        <span class="mx-0.5 h-3.5 w-px shrink-0 bg-white/16" />
      </template>

      <UiTooltip v-if="allowPreview" :text="t('spaces.richtext.image.preview')" side="top">
        <button
          type="button"
          data-testid="image-preview"
          :aria-label="t('spaces.richtext.image.preview')"
          class="grid size-6 shrink-0 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
          @mousedown.prevent.stop
          @click.stop="emit('preview')"
        >
          <Maximize2 class="pointer-events-none size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>

      <UiTooltip v-if="isEditable" :text="t('common.delete')" side="top">
        <button
          type="button"
          data-testid="image-remove"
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
