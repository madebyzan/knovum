<script setup lang="ts">
import { Globe, LocateFixed, Play } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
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
const isFileCover = computed(() => props.preview.variant === "file-cover");
const usesPaperFrame = computed(() => !hasVisualMedia.value || isFileCover.value);
</script>

<template>
  <div
    class="rail-preview group relative w-full shrink-0"
    :data-preview-variant="preview.variant"
    :data-preview-kind="preview.kind"
  >
    <div
      class="rail-preview-surface relative overflow-hidden rounded-[10px] group-active:scale-[0.982]"
      :class="
        usesPaperFrame
          ? 'border border-stroke-default bg-surface-document group-focus-within:border-stroke-default-hover group-hover:border-stroke-default-hover'
          : preview.variant === 'video'
            ? 'bg-black/92'
            : 'bg-surface-muted/40'
      "
    >
      <!-- Document / PDF cover: top-aligned sheet thumbnail + compact 1-line title/page footer so white PDFs stay distinguishable -->
      <button
        v-if="preview.variant === 'file-cover'"
        type="button"
        class="block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :aria-label="preview.title"
        @click="emit('open', $event)"
      >
        <div
          class="relative w-full overflow-hidden bg-surface-document"
          :style="preview.aspectRatio ? { aspectRatio: String(preview.aspectRatio) } : undefined"
        >
          <img
            :src="preview.thumbnail"
            :alt="preview.title"
            class="rail-media size-full object-cover object-top group-focus-within:scale-[1.04] group-hover:scale-[1.04]"
            loading="lazy"
            decoding="async"
          />
          <span
            aria-hidden="true"
            class="rail-paper-fade pointer-events-none absolute inset-x-0 bottom-0 h-7"
          />
        </div>
        <div class="flex items-center justify-between gap-1.5 border-t border-stroke-divider/70 px-2 py-1.5">
          <span class="truncate text-[10px] leading-[1.3] font-medium text-fg-primary">
            {{ preview.title }}
          </span>
          <span
            v-if="preview.pageCount"
            class="shrink-0 text-[9px] leading-none font-medium text-fg-tertiary tabular-nums"
          >
            {{ preview.pageCount }}p
          </span>
        </div>
      </button>

      <!-- Full-bleed visual media (images, videos, website OG covers) -->
      <button
        v-else-if="isVisualRelatedNodePreview(preview)"
        type="button"
        class="relative block w-full cursor-pointer overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :style="preview.aspectRatio ? { aspectRatio: String(preview.aspectRatio) } : undefined"
        :aria-label="preview.title"
        @click="emit('open', $event)"
      >
        <img
          :src="preview.thumbnail"
          :alt="preview.title"
          class="rail-media size-full object-cover group-focus-within:scale-[1.045] group-hover:scale-[1.045]"
          :class="preview.focalAnchor === 'top' ? 'object-top' : 'object-center'"
          loading="lazy"
          decoding="async"
        />

        <!-- Crisp inset optical rim without dulling bright artwork -->
        <span
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 rounded-[10px] ring-1 ring-black/[0.08] transition-shadow duration-240 ease-out ring-inset group-focus-within:ring-black/[0.18] group-hover:ring-black/[0.18] dark:ring-white/[0.1] dark:group-focus-within:ring-white/[0.24] dark:group-hover:ring-white/[0.24]"
        />

        <span
          v-if="preview.variant === 'video'"
          class="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded-[4px] bg-black/62 px-1.5 py-0.5 text-[8.5px] leading-none font-medium text-white/95 tabular-nums transition-opacity duration-180 ease-out group-focus-within:opacity-0 group-hover:opacity-0"
        >
          <Play class="size-2 fill-current" />
          <span v-if="preview.durationLabel">{{ preview.durationLabel }}</span>
        </span>
        <span
          v-else-if="preview.variant === 'website-cover'"
          class="pointer-events-none absolute bottom-1.5 left-1.5 grid size-4 place-items-center overflow-hidden rounded-[4px] bg-black/58 transition-opacity duration-180 ease-out group-focus-within:opacity-0 group-hover:opacity-0"
        >
          <img
            v-if="preview.favicon"
            :src="preview.favicon"
            alt=""
            class="size-2.5 object-contain"
            loading="lazy"
            decoding="async"
          />
          <Globe v-else class="size-2.5 text-white/90" :stroke-width="1.75" />
        </span>

        <!-- Multi-stop velvet bottom title veil gliding upward on hover -->
        <div
          class="rail-caption pointer-events-none absolute inset-x-0 bottom-0 translate-y-1.5 px-2 pt-7 pb-1.5 opacity-0 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100"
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
      <UiTooltip :text="t('spaces.canvas.revealInCanvas')" side="top">
        <button
          type="button"
          class="rail-locate absolute top-1.5 right-1.5 z-10 grid size-5 scale-90 cursor-pointer place-items-center rounded-md opacity-0 group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:scale-100 group-hover:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :class="
            usesPaperFrame
              ? 'border border-stroke-default bg-surface-document/95 text-fg-tertiary hover:border-stroke-default-hover hover:bg-surface-control-hover hover:text-fg-primary'
              : 'bg-black/62 text-white hover:bg-black/86'
          "
          :aria-label="`${t('spaces.canvas.revealInCanvas')}: ${preview.title}`"
          @click.stop="emit('locate')"
        >
          <LocateFixed class="size-2.5" :stroke-width="1.75" />
        </button>
      </UiTooltip>
    </div>
  </div>
</template>

<style scoped>
.rail-preview {
  contain: layout style;
}

.rail-preview-surface {
  transition:
    scale var(--knovum-motion-base) var(--ease-standard),
    border-color 200ms var(--ease-standard);
}

.rail-media {
  transition: scale 360ms var(--ease-standard);
}

.rail-paper-fade {
  background: linear-gradient(
    to top,
    var(--color-surface-document) 0%,
    color-mix(in oklch, var(--color-surface-document) 78%, transparent) 48%,
    transparent 100%
  );
}

.rail-caption {
  background: linear-gradient(
    to top,
    rgb(10 12 16 / 0.84) 0%,
    rgb(10 12 16 / 0.5) 48%,
    rgb(10 12 16 / 0.14) 78%,
    transparent 100%
  );
  transition:
    opacity var(--knovum-motion-panel) var(--ease-standard),
    translate var(--knovum-motion-panel) var(--ease-standard);
}

.rail-locate {
  transition:
    opacity var(--knovum-motion-base) var(--ease-standard),
    scale 200ms var(--ease-standard),
    background-color var(--knovum-motion-fast) var(--ease-standard),
    border-color var(--knovum-motion-fast) var(--ease-standard),
    color var(--knovum-motion-fast) var(--ease-standard);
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
