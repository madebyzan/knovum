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

const isPaperFramed = computed(() => !isFullBleedVisual.value || props.preview.variant === "file-cover");
</script>

<template>
  <div
    class="group relative w-full shrink-0"
    :data-preview-variant="preview.variant"
    :data-preview-kind="preview.kind"
  >
    <!-- Silky horizontal slide-out pull toward the canvas on hover (like sliding a card out of a stack) -->
    <div
      class="rail-card relative overflow-hidden rounded-lg group-focus-within:translate-x-0.5 group-hover:translate-x-[3px] group-active:translate-x-0.5 group-active:scale-[0.985]"
      :class="
        isPaperFramed
          ? 'border border-stroke-default bg-surface-document group-focus-within:border-stroke-default-hover group-hover:border-stroke-default-hover'
          : preview.variant === 'video'
            ? 'bg-black/92'
            : 'bg-surface-muted/40'
      "
    >
      <button
        v-if="
          preview.variant === 'image' ||
          preview.variant === 'video' ||
          preview.variant === 'file-cover' ||
          preview.variant === 'website-cover'
        "
        type="button"
        class="relative block w-full cursor-pointer overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :style="preview.aspectRatio ? { aspectRatio: String(preview.aspectRatio) } : undefined"
        :aria-label="preview.title"
        @click="emit('open', $event)"
      >
        <img
          :src="preview.thumbnail"
          :alt="preview.title"
          class="size-full object-cover"
          :class="preview.focalAnchor === 'top' ? 'object-top' : 'object-center'"
          loading="lazy"
          decoding="async"
        />

        <!-- Optical rim + gentle gallery veil -->
        <span
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 rounded-lg bg-black/0 transition-colors duration-260 ease-out group-hover:bg-black/[0.06]"
          :class="
            !isPaperFramed &&
            'ring-1 ring-black/[0.07] ring-inset group-hover:ring-black/[0.16] dark:ring-white/[0.1] dark:group-hover:ring-white/[0.22]'
          "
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
          class="rail-caption pointer-events-none absolute inset-x-0 bottom-0 translate-y-1.5 bg-gradient-to-t from-black/80 via-black/38 to-transparent px-2 pt-7 pb-1.5 opacity-0 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100"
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

      <!-- Crisp locate button emerging with subtle spring -->
      <button
        type="button"
        class="rail-locate absolute top-1.5 right-1.5 z-10 grid size-5 scale-85 cursor-pointer place-items-center rounded-md opacity-0 group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:scale-100 group-hover:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :class="
          isFullBleedVisual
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
.rail-card {
  transition:
    translate 340ms cubic-bezier(0.16, 1, 0.3, 1),
    scale 120ms cubic-bezier(0.16, 1, 0.3, 1),
    border-color 220ms ease;
}

.rail-caption {
  transition:
    opacity 260ms cubic-bezier(0.16, 1, 0.3, 1),
    translate 300ms cubic-bezier(0.16, 1, 0.3, 1);
}

.rail-locate {
  transition:
    opacity 200ms cubic-bezier(0.16, 1, 0.3, 1),
    scale 280ms cubic-bezier(0.22, 1.18, 0.36, 1),
    background-color 140ms ease,
    border-color 140ms ease,
    color 140ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .rail-card,
  .rail-caption,
  .rail-locate {
    transition: none;
  }
}
</style>
