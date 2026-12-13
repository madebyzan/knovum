<script setup lang="ts">
import { Globe2, LocateFixed, Play } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { RelatedNodePreview } from "../related-node-preview-projection";
import SpaceReaderRelatedEditorialPreview from "./SpaceReaderRelatedEditorialPreview.vue";

const props = defineProps<{
  preview: RelatedNodePreview;
}>();

const emit = defineEmits<{
  open: [event: MouseEvent];
  locate: [];
}>();

const { t } = useI18n();

const isFullBleedVisual = computed(
  () =>
    props.preview.variant === "image" ||
    props.preview.variant === "video" ||
    props.preview.variant === "file-cover" ||
    props.preview.variant === "website-cover",
);
</script>

<template>
  <div
    class="rail-preview group pointer-events-auto relative w-full shrink-0"
    :data-preview-variant="preview.variant"
    :data-preview-kind="preview.kind"
  >
    <div
      class="rail-preview-surface relative rounded-[10px] bg-surface-panel shadow-[0_1px_3px_rgba(15,23,42,0.06),0_3px_10px_-4px_rgba(15,23,42,0.08)] ring-1 ring-black/[0.06] transition-[box-shadow,transform] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] group-focus-within:shadow-[0_6px_16px_-6px_rgba(15,23,42,0.14),0_1px_4px_rgba(15,23,42,0.06)] group-focus-within:ring-black/[0.12] group-hover:shadow-[0_6px_16px_-6px_rgba(15,23,42,0.14),0_1px_4px_rgba(15,23,42,0.06)] group-hover:ring-black/[0.12] active:scale-[0.99] dark:ring-white/[0.09] dark:group-focus-within:ring-white/[0.18] dark:group-hover:ring-white/[0.18]"
    >
      <div class="relative overflow-hidden rounded-[10px]">
        <!-- Full-bleed image, video, document cover, or website OG cover -->
        <button
          v-if="
            preview.variant === 'image' ||
            preview.variant === 'video' ||
            preview.variant === 'file-cover' ||
            preview.variant === 'website-cover'
          "
          type="button"
          class="relative block w-full cursor-pointer overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :class="preview.variant === 'video' ? 'bg-black/90' : 'bg-surface-muted/40'"
          :style="preview.aspectRatio ? { aspectRatio: String(preview.aspectRatio) } : undefined"
          :aria-label="preview.title"
          @click="emit('open', $event)"
        >
          <img
            :src="preview.thumbnail"
            :alt="preview.title"
            class="size-full object-cover transition-transform duration-320 ease-[cubic-bezier(0.22,1,0.36,1)] group-focus-within:scale-[1.02] group-hover:scale-[1.02] motion-reduce:transition-none"
            :class="preview.focalAnchor === 'top' ? 'object-top' : 'object-center'"
            loading="lazy"
            decoding="async"
          />
          <span
            v-if="preview.variant === 'video'"
            class="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-[5px] bg-black/70 px-1.5 py-0.5 text-[9px] font-medium text-white tabular-nums backdrop-blur-xs transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0"
          >
            <Play class="size-2 fill-current" />
            <span v-if="preview.durationLabel">{{ preview.durationLabel }}</span>
          </span>
          <span
            v-else-if="preview.variant === 'file-cover' && preview.pageCount"
            class="pointer-events-none absolute right-1.5 bottom-1.5 rounded-[5px] bg-black/62 px-1.5 py-0.5 text-[9px] font-medium text-white tabular-nums backdrop-blur-xs transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0"
          >
            {{ preview.pageCount }}p
          </span>
          <span
            v-else-if="preview.variant === 'website-cover'"
            class="pointer-events-none absolute bottom-1.5 left-1.5 grid size-4 place-items-center overflow-hidden rounded-[4px] bg-black/60 backdrop-blur-xs transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0"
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
          <div
            class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/82 via-black/38 to-transparent px-2 pt-6 pb-1.5 opacity-0 transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-focus-within:opacity-100 group-hover:opacity-100"
          >
            <p
              v-if="preview.variant === 'website-cover' && preview.domainLabel"
              class="truncate text-[9px] leading-[1.2] text-white/75"
            >
              {{ preview.domainLabel }}
            </p>
            <p class="truncate text-[10px] leading-[1.3] font-medium text-white">{{ preview.title }}</p>
          </div>
        </button>

        <!-- Compact text / acoustic previews for text-only websites, audio, and documents -->
        <SpaceReaderRelatedEditorialPreview v-else :preview="preview" @open="emit('open', $event)" />

        <!-- Subtle locate-on-canvas action revealed purely via opacity -->
        <button
          type="button"
          class="rail-locate-btn absolute top-1.5 right-1.5 z-10 grid size-5 cursor-pointer place-items-center rounded-full bg-black/56 text-white opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-black/78 focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :class="
            !isFullBleedVisual &&
            '!bg-surface-control !text-fg-tertiary hover:!bg-surface-control-hover hover:!text-fg-primary'
          "
          :aria-label="`${t('spaces.canvas.revealInCanvas')}: ${preview.title}`"
          :title="t('spaces.canvas.revealInCanvas')"
          @click.stop="emit('locate')"
        >
          <LocateFixed class="size-2.5" :stroke-width="1.8" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rail-preview {
  contain: layout style;
}

@media (prefers-reduced-motion: reduce) {
  .rail-preview-surface,
  .rail-locate-btn {
    transition: none;
  }
}
</style>
