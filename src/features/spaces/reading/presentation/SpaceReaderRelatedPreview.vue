<script setup lang="ts">
import { Globe2, LocateFixed, Play } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { isVisualRelatedNodePreview, type RelatedNodePreview } from "../related-node-preview-projection";
import SpaceReaderRelatedEditorialPreview from "./SpaceReaderRelatedEditorialPreview.vue";

const props = defineProps<{
  preview: RelatedNodePreview;
}>();

const emit = defineEmits<{
  open: [event: MouseEvent];
  locate: [];
}>();

const { t } = useI18n();

const hasVisualMedia = computed(() => isVisualRelatedNodePreview(props.preview));
const usesPaperFrame = computed(() => !hasVisualMedia.value || props.preview.variant === "file-cover");
</script>

<template>
  <div
    class="rail-preview group relative w-full shrink-0"
    :data-preview-variant="preview.variant"
    :data-preview-kind="preview.kind"
  >
    <div
      class="rail-preview-surface relative overflow-hidden rounded-lg group-active:scale-[0.985]"
      :class="
        usesPaperFrame
          ? 'border border-stroke-default bg-surface-document group-focus-within:border-stroke-default-hover group-hover:border-stroke-default-hover'
          : preview.variant === 'video'
            ? 'bg-black/92'
            : 'bg-surface-muted/40'
      "
    >
      <button
        v-if="isVisualRelatedNodePreview(preview)"
        type="button"
        class="relative block w-full cursor-pointer overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :style="preview.aspectRatio ? { aspectRatio: String(preview.aspectRatio) } : undefined"
        :aria-label="preview.title"
        @click="emit('open', $event)"
      >
        <img
          :src="preview.thumbnail"
          :alt="preview.title"
          class="rail-media size-full object-cover group-focus-within:scale-[1.035] group-hover:scale-[1.035]"
          :class="preview.focalAnchor === 'top' ? 'object-top' : 'object-center'"
          loading="lazy"
          decoding="async"
        />

        <!-- Crisp inset optical rim without dulling bright artwork -->
        <span
          v-if="!usesPaperFrame"
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-black/[0.07] ring-inset transition-shadow duration-220 ease-out group-focus-within:ring-black/[0.15] group-hover:ring-black/[0.15] dark:ring-white/[0.1] dark:group-focus-within:ring-white/[0.22] dark:group-hover:ring-white/[0.22]"
        />

        <span
          v-if="preview.variant === 'video'"
          class="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded-[4px] bg-black/58 px-1.5 py-0.5 text-[8.5px] leading-none font-medium text-white/95 tabular-nums transition-opacity duration-200 ease-out group-focus-within:opacity-0 group-hover:opacity-0"
        >
          <Play class="size-2 fill-current" />
          <span v-if="preview.durationLabel">{{ preview.durationLabel }}</span>
        </span>
        <span
          v-else-if="preview.variant === 'file-cover' && preview.pageCount"
          class="pointer-events-none absolute right-1.5 bottom-1.5 rounded-[4px] bg-black/52 px-1.5 py-0.5 text-[8.5px] leading-none font-medium text-white/95 tabular-nums transition-opacity duration-200 ease-out group-focus-within:opacity-0 group-hover:opacity-0"
        >
          {{ preview.pageCount }}p
        </span>
        <span
          v-else-if="preview.variant === 'website-cover'"
          class="pointer-events-none absolute bottom-1.5 left-1.5 grid size-4 place-items-center overflow-hidden rounded-[4px] bg-black/56 transition-opacity duration-200 ease-out group-focus-within:opacity-0 group-hover:opacity-0"
        >
          <img
            v-if="preview.favicon"
            :src="preview.favicon"
            alt=""
            class="size-2.5 object-contain"
            loading="lazy"
            decoding="async"
          />
          <Globe2 v-else class="size-2.5 text-white/90" :stroke-width="1.8" />
        </span>

        <!-- Fluid bottom title veil gliding upward on hover -->
        <div
          class="rail-caption pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 bg-gradient-to-t from-black/80 via-black/36 to-transparent px-2 pt-7 pb-1.5 opacity-0 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100"
        >
          <p
            v-if="preview.variant === 'website-cover' && preview.domainLabel"
            class="truncate text-[8.5px] leading-[1.2] text-white/78"
          >
            {{ preview.domainLabel }}
          </p>
          <p class="truncate text-[10px] leading-[1.3] font-medium text-white">{{ preview.title }}</p>
        </div>
      </button>

      <SpaceReaderRelatedEditorialPreview v-else :preview="preview" @open="emit('open', $event)" />

      <!-- Quiet locate-on-canvas action revealed on hover -->
      <button
        type="button"
        class="rail-locate absolute top-1.5 right-1.5 z-10 grid size-5 scale-95 cursor-pointer place-items-center rounded-md opacity-0 group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:scale-100 group-hover:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :class="
          hasVisualMedia
            ? 'bg-black/62 text-white hover:bg-black/86'
            : 'border border-stroke-default bg-surface-document/95 text-fg-tertiary hover:border-stroke-default-hover hover:bg-surface-control-hover hover:text-fg-primary'
        "
        :aria-label="`${t('spaces.canvas.revealInCanvas')}: ${preview.title}`"
        :title="t('spaces.canvas.revealInCanvas')"
        @click.stop="emit('locate')"
      >
        <LocateFixed class="size-2.5" :stroke-width="1.8" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.rail-preview {
  contain: layout style;
}

.rail-preview-surface {
  transition:
    scale 140ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 200ms ease;
}

.rail-media {
  transition: scale 380ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-caption {
  transition:
    opacity 240ms cubic-bezier(0.22, 1, 0.36, 1),
    translate 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-locate {
  transition:
    opacity 180ms cubic-bezier(0.22, 1, 0.36, 1),
    scale 200ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 140ms ease,
    border-color 140ms ease,
    color 140ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .rail-preview-surface,
  .rail-media,
  .rail-caption,
  .rail-locate {
    transition: none;
  }
}
</style>
