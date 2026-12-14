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
    class="group relative w-full shrink-0"
    :data-preview-variant="preview.variant"
    :data-preview-kind="preview.kind"
  >
    <!-- Crisp tactile card: gentle GPU lift + border contrast on hover, zero heavy shadows, zero image scale churn -->
    <div
      class="rail-card relative overflow-hidden rounded-panel border border-stroke-default group-focus-within:border-stroke-strong group-hover:-translate-y-0.5 group-hover:border-stroke-strong group-active:translate-y-0 group-active:scale-[0.985]"
      :class="preview.variant === 'video' ? 'bg-black/92' : 'bg-surface-document'"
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
        :class="preview.variant === 'video' ? 'bg-black/92' : 'bg-surface-document'"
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
        <!-- Whisper-subtle inner optical hairline keeps white PDF slides & bright photos crisp -->
        <span
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 rounded-panel ring-1 ring-black/[0.045] ring-inset dark:ring-white/[0.07]"
        />
        <span
          v-if="preview.variant === 'video'"
          class="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded-[4px] bg-black/58 px-1.5 py-0.5 text-[8.5px] leading-none font-medium text-white/95 tabular-nums transition-opacity duration-160 ease-standard group-focus-within:opacity-0 group-hover:opacity-0"
        >
          <Play class="size-2 fill-current" />
          <span v-if="preview.durationLabel">{{ preview.durationLabel }}</span>
        </span>
        <span
          v-else-if="preview.variant === 'file-cover' && preview.pageCount"
          class="pointer-events-none absolute right-1.5 bottom-1.5 rounded-[4px] bg-black/52 px-1.5 py-0.5 text-[8.5px] leading-none font-medium text-white/95 tabular-nums transition-opacity duration-160 ease-standard group-focus-within:opacity-0 group-hover:opacity-0"
        >
          {{ preview.pageCount }}p
        </span>
        <span
          v-else-if="preview.variant === 'website-cover'"
          class="pointer-events-none absolute bottom-1.5 left-1.5 grid size-4 place-items-center overflow-hidden rounded-[4px] bg-black/58 transition-opacity duration-160 ease-standard group-focus-within:opacity-0 group-hover:opacity-0"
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

        <!-- Smooth caption scrim gliding up on hover -->
        <div
          class="rail-caption-scrim pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 bg-gradient-to-t from-black/82 via-black/42 to-transparent px-2 pt-7 pb-1.5 opacity-0 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100"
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

      <!-- Tactile locate-on-canvas micro-button revealed smoothly on hover -->
      <button
        type="button"
        class="rail-locate-btn absolute top-1.5 right-1.5 z-10 grid size-5 scale-90 cursor-pointer place-items-center rounded-md opacity-0 group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:scale-100 group-hover:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :class="
          isFullBleedVisual
            ? 'bg-black/68 text-white hover:bg-black/88'
            : 'border border-stroke-default bg-surface-document/95 text-fg-tertiary hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary'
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
    translate 180ms var(--ease-standard),
    scale 90ms var(--ease-standard),
    border-color 150ms var(--ease-standard);
}

.rail-caption-scrim {
  transition:
    opacity 180ms var(--ease-standard),
    translate 200ms var(--ease-standard);
}

.rail-locate-btn {
  transition:
    opacity 150ms var(--ease-standard),
    scale 160ms var(--ease-standard),
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .rail-card,
  .rail-caption-scrim,
  .rail-locate-btn {
    transition: none;
  }
}
</style>
