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
      class="rail-preview-surface relative rounded-[11px] bg-surface-panel shadow-[0_1px_2px_rgba(15,23,42,0.05),0_3px_10px_-4px_rgba(15,23,42,0.09)] ring-1 ring-black/[0.065] dark:ring-white/[0.095]"
    >
      <!-- Pre-rasterized elevation halo: animates opacity only (zero shadow repaint on hover) -->
      <span
        aria-hidden="true"
        class="rail-preview-elevation pointer-events-none absolute inset-0 rounded-[11px] shadow-[0_8px_20px_-6px_rgba(15,23,42,0.16),0_2px_6px_-1px_rgba(15,23,42,0.07)] ring-1 ring-black/[0.13] dark:ring-white/[0.2]"
      />

      <div class="relative overflow-hidden rounded-[11px]">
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
          :class="preview.variant === 'video' ? 'bg-black/92' : 'bg-surface-muted/50'"
          :style="preview.aspectRatio ? { aspectRatio: String(preview.aspectRatio) } : undefined"
          :aria-label="preview.title"
          @click="emit('open', $event)"
        >
          <img
            :src="preview.thumbnail"
            :alt="preview.title"
            class="rail-preview-media size-full object-cover"
            :class="preview.focalAnchor === 'top' ? 'object-top' : 'object-center'"
            loading="lazy"
            decoding="async"
          />
          <!-- Hairline inner optical rim keeps light PDF covers & white screenshots crisp -->
          <span
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 rounded-[11px] ring-1 ring-black/[0.055] ring-inset dark:ring-white/[0.08]"
          />
          <span
            v-if="preview.variant === 'video'"
            class="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-[5px] bg-neutral-950/78 px-1.5 py-0.5 text-[9px] font-medium text-white/95 tabular-nums shadow-[0_1px_2px_rgba(0,0,0,0.28)] ring-1 ring-white/14 transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0"
          >
            <Play class="size-2 fill-current" />
            <span v-if="preview.durationLabel">{{ preview.durationLabel }}</span>
          </span>
          <span
            v-else-if="preview.variant === 'file-cover' && preview.pageCount"
            class="pointer-events-none absolute right-1.5 bottom-1.5 rounded-[5px] bg-neutral-950/74 px-1.5 py-0.5 text-[9px] font-medium text-white/95 tabular-nums shadow-[0_1px_2px_rgba(0,0,0,0.24)] ring-1 ring-white/14 transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0"
          >
            {{ preview.pageCount }}p
          </span>
          <span
            v-else-if="preview.variant === 'website-cover'"
            class="pointer-events-none absolute bottom-1.5 left-1.5 grid size-4 place-items-center overflow-hidden rounded-[4px] bg-neutral-950/74 shadow-[0_1px_2px_rgba(0,0,0,0.24)] ring-1 ring-white/14 transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0"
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
            class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/84 via-black/42 to-transparent px-2 pt-7 pb-1.5 opacity-0 transition-opacity duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] group-focus-within:opacity-100 group-hover:opacity-100"
          >
            <p
              v-if="preview.variant === 'website-cover' && preview.domainLabel"
              class="truncate text-[9px] leading-[1.2] text-white/78"
            >
              {{ preview.domainLabel }}
            </p>
            <p class="truncate text-[10.5px] leading-[1.3] font-medium text-white">{{ preview.title }}</p>
          </div>
        </button>

        <!-- Compact text / acoustic previews for text-only websites, audio, and documents -->
        <SpaceReaderRelatedEditorialPreview v-else :preview="preview" @open="emit('open', $event)" />

        <!-- Subtle locate-on-canvas action revealed purely via opacity -->
        <button
          type="button"
          class="rail-locate-btn absolute top-1.5 right-1.5 z-10 grid size-5 cursor-pointer place-items-center rounded-full bg-neutral-950/68 text-white opacity-0 shadow-[0_1px_3px_rgba(0,0,0,0.28)] ring-1 ring-white/15 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-neutral-950/86 focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :class="
            !isFullBleedVisual &&
            '!bg-surface-control !text-fg-tertiary !shadow-none !ring-black/[0.06] hover:!bg-surface-control-hover hover:!text-fg-primary dark:!ring-white/[0.1]'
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
  content-visibility: auto;
  contain-intrinsic-size: auto 132px auto 112px;
}

.rail-preview-surface {
  transform: translate3d(0, 0, 0);
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-preview:hover .rail-preview-surface,
.rail-preview:focus-within .rail-preview-surface {
  transform: translate3d(0, -1.5px, 0);
}

.rail-preview:active .rail-preview-surface {
  transform: translate3d(0, 0, 0) scale(0.985);
  transition-duration: 100ms;
}

.rail-preview-elevation {
  opacity: 0;
  transition: opacity 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-preview:hover .rail-preview-elevation,
.rail-preview:focus-within .rail-preview-elevation {
  opacity: 1;
}

.rail-preview-media {
  transform: scale(1);
  transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-preview:hover .rail-preview-media,
.rail-preview:focus-within .rail-preview-media {
  transform: scale(1.025);
}

@media (prefers-reduced-motion: reduce) {
  .rail-preview-surface,
  .rail-preview-elevation,
  .rail-preview-media,
  .rail-locate-btn {
    transition: none;
  }
}
</style>
