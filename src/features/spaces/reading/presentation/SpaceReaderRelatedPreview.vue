<script setup lang="ts">
import { LocateFixed, Play } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { RelatedNodePreview } from "./related-node-preview-projection";
import SpaceReaderRelatedEditorial from "./SpaceReaderRelatedEditorial.vue";

const props = defineProps<{
  preview: RelatedNodePreview;
}>();

const emit = defineEmits<{
  open: [event: MouseEvent];
  locate: [];
}>();

const { t } = useI18n();

const isFullBleedMedia = computed(
  () => props.preview.variant === "image" || props.preview.variant === "video",
);

const hasTopMedia = computed(
  () =>
    isFullBleedMedia.value ||
    props.preview.variant === "file-cover" ||
    (props.preview.variant === "website" && Boolean(props.preview.thumbnail)),
);
</script>

<template>
  <!-- Stationary outer hit-target prevents bottom-edge hover oscillation when inner surface lifts -->
  <div
    class="rail-card group pointer-events-auto relative w-[156px] shrink-0"
    :data-preview-variant="preview.variant"
    :data-preview-kind="preview.kind"
  >
    <div
      class="rail-card-surface relative rounded-[12px] bg-surface-panel shadow-[0_1px_3px_rgba(15,23,42,0.06),0_4px_12px_-4px_rgba(15,23,42,0.08)] ring-1 ring-black/[0.06] dark:ring-white/[0.09]"
    >
      <!-- GPU-composited elevated shadow layer (animates opacity only) -->
      <span
        aria-hidden="true"
        class="rail-card-elevation pointer-events-none absolute inset-0 rounded-[12px] shadow-[0_8px_22px_-6px_rgba(15,23,42,0.18),0_2px_6px_rgba(15,23,42,0.08)] ring-1 ring-black/[0.1] dark:ring-white/[0.16]"
      />

      <div class="relative overflow-hidden rounded-[12px]">
        <!-- Full-bleed image or video preview preserving true natural proportions -->
        <button
          v-if="isFullBleedMedia"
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
            class="rail-card-media size-full object-cover"
            :class="preview.cropTop ? 'object-top' : 'object-center'"
            loading="lazy"
            decoding="async"
          />
          <span
            v-if="preview.variant === 'video'"
            class="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-[5px] bg-black/70 px-1.5 py-0.5 text-[9.5px] font-medium text-white tabular-nums backdrop-blur-xs transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0"
          >
            <Play class="size-2 fill-current" />
            <span v-if="preview.durationLabel">{{ preview.durationLabel }}</span>
          </span>
          <div
            class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/78 via-black/30 to-transparent px-2.5 pt-6 pb-2 opacity-0 transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-focus-within:opacity-100 group-hover:opacity-100"
          >
            <p class="truncate text-[10.5px] font-medium text-white">{{ preview.title }}</p>
          </div>
        </button>

        <!-- Structured editorial cards for PDFs/slides, websites, audio, and documents -->
        <SpaceReaderRelatedEditorial v-else :preview="preview" @open="emit('open', $event)" />

        <!-- Subtle locate-on-canvas action revealed purely via opacity (zero scale shimmer) -->
        <button
          type="button"
          class="rail-locate-btn absolute top-1.5 right-1.5 z-10 grid size-5 cursor-pointer place-items-center rounded-full bg-black/56 text-white hover:bg-black/78 focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :class="
            !hasTopMedia &&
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
.rail-card {
  contain: layout style;
}

.rail-card-surface {
  transform: translate3d(0, 0, 0);
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-card:hover .rail-card-surface,
.rail-card:focus-within .rail-card-surface {
  transform: translate3d(0, -2px, 0);
}

.rail-card:active .rail-card-surface {
  transform: translate3d(0, 0, 0) scale(0.985);
  transition-duration: 100ms;
}

.rail-card-elevation {
  opacity: 0;
  transition: opacity 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-card:hover .rail-card-elevation,
.rail-card:focus-within .rail-card-elevation {
  opacity: 1;
}

.rail-card :deep(.rail-card-media) {
  transform: scale(1);
  transition: transform 360ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-card:hover :deep(.rail-card-media),
.rail-card:focus-within :deep(.rail-card-media) {
  transform: scale(1.03);
}

.rail-locate-btn {
  opacity: 0;
  transition:
    opacity 160ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 150ms ease;
}

.rail-card:hover .rail-locate-btn,
.rail-card:focus-within .rail-locate-btn {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .rail-card-surface,
  .rail-card-elevation,
  .rail-card :deep(.rail-card-media),
  .rail-locate-btn {
    transition: none;
  }
}
</style>
