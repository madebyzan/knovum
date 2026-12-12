<script setup lang="ts">
import { Globe, LocateFixed, Play } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { ReaderContextRailItem } from "./use-reader-context-rail";

const STACK_TILT_DEGREES = [-1.8, 1.4, -1.1, 1.6, -1.4, 1.2] as const;

const props = defineProps<{
  item: ReaderContextRailItem;
  index: number;
}>();

const emit = defineEmits<{
  open: [event: MouseEvent];
  locate: [];
}>();

const { t } = useI18n();

const tiltStyle = computed(() => ({
  "--stack-tilt": `${STACK_TILT_DEGREES[props.index % STACK_TILT_DEGREES.length] ?? 0}deg`,
}));
</script>

<template>
  <div
    class="context-print-item group pointer-events-auto relative w-[148px] shrink-0 rounded-[14px] bg-surface-panel p-[3px] shadow-[0_4px_14px_-4px_rgba(15,23,42,0.14),0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-black/[0.07] dark:ring-white/[0.1]"
    :class="index > 0 ? '-mt-1.5' : ''"
    :style="tiltStyle"
  >
    <div class="relative overflow-hidden rounded-[11px]">
      <!-- Pure full-bleed gallery image print -->
      <button
        v-if="item.variant === 'image'"
        type="button"
        class="relative block w-full cursor-pointer overflow-hidden bg-surface-muted/40 text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :style="item.aspectRatio ? { aspectRatio: String(item.aspectRatio) } : undefined"
        :aria-label="item.title"
        @click="emit('open', $event)"
      >
        <img
          :src="item.thumbnail"
          :alt="item.title"
          class="size-full object-cover"
          loading="lazy"
          decoding="async"
        />
        <div
          class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-2 pt-6 pb-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
        >
          <p class="truncate text-[10.5px] font-medium text-white">{{ item.title }}</p>
          <p v-if="item.relationLabel" class="truncate text-[9.5px] text-white/75">
            {{ item.relationLabel }}
          </p>
        </div>
      </button>

      <!-- Full-bleed video cover print -->
      <button
        v-else-if="item.variant === 'video'"
        type="button"
        class="relative block aspect-[16/10] w-full cursor-pointer overflow-hidden bg-black/90 text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :aria-label="item.title"
        @click="emit('open', $event)"
      >
        <img
          :src="item.thumbnail"
          :alt="item.title"
          class="size-full object-cover"
          loading="lazy"
          decoding="async"
        />
        <span
          class="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded bg-black/72 px-1.5 py-0.5 text-[9.5px] font-medium text-white tabular-nums transition-opacity duration-150 group-hover:opacity-0"
        >
          <Play class="size-2.5 fill-current" />
          <span v-if="item.durationLabel">{{ item.durationLabel }}</span>
        </span>
        <div
          class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/82 via-black/40 to-transparent px-2 pt-7 pb-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
        >
          <p class="truncate text-[10.5px] font-medium text-white">{{ item.title }}</p>
          <p v-if="item.durationLabel || item.relationLabel" class="truncate text-[9.5px] text-white/75 tabular-nums">
            <template v-if="item.durationLabel">{{ item.durationLabel }}</template>
            <template v-if="item.durationLabel && item.relationLabel"> · </template>
            <template v-if="item.relationLabel">{{ item.relationLabel }}</template>
          </p>
        </div>
      </button>

      <!-- Full-bleed website cover print -->
      <button
        v-else-if="item.variant === 'website'"
        type="button"
        class="relative block aspect-[16/10] w-full cursor-pointer overflow-hidden bg-surface-muted text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :aria-label="item.title"
        @click="emit('open', $event)"
      >
        <img
          :src="item.thumbnail"
          :alt="item.title"
          class="size-full object-cover"
          loading="lazy"
          decoding="async"
        />
        <div
          class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/84 via-black/46 to-transparent px-2 pt-7 pb-1.5"
        >
          <div v-if="item.domainLabel" class="flex items-center gap-1 text-[9.5px] text-white/75">
            <Globe class="size-2.5 shrink-0" :stroke-width="1.75" />
            <span class="truncate">{{ item.domainLabel }}</span>
          </div>
          <p class="truncate text-[10.5px] font-medium text-white">{{ item.title }}</p>
        </div>
      </button>

      <!-- Compact paper-sheet print for Markdown / Note / PDF / File / Audio -->
      <button
        v-else
        type="button"
        class="block w-full cursor-pointer bg-surface-panel text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
        @click="emit('open', $event)"
      >
        <div
          v-if="item.thumbnail"
          class="aspect-[4/3] w-full overflow-hidden border-b border-stroke-divider/45 bg-surface-muted/35"
        >
          <img
            :src="item.thumbnail"
            :alt="item.title"
            class="size-full object-cover object-top"
            loading="lazy"
            decoding="async"
          />
        </div>
        <div class="space-y-1 px-2 py-1.5">
          <div class="flex items-center gap-1">
            <component
              :is="nodeIcon(item.kind)"
              class="size-3 shrink-0 text-fg-tertiary"
              :stroke-width="1.65"
            />
            <span class="min-w-0 flex-1 truncate text-[10.5px] font-medium text-fg-primary">
              {{ item.title }}
            </span>
          </div>
          <p v-if="item.excerpt" class="line-clamp-2 text-[9.5px] leading-snug text-fg-tertiary">
            {{ item.excerpt }}
          </p>
          <p v-else-if="item.relationLabel" class="truncate text-[9.5px] text-fg-tertiary">
            {{ item.relationLabel }}
          </p>
        </div>
      </button>

      <!-- Locate-on-canvas button revealed softly on hover -->
      <button
        type="button"
        class="absolute top-1.5 right-1.5 z-10 grid size-5 cursor-pointer place-items-center rounded-full bg-black/58 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 hover:bg-black/78 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :class="
          item.variant === 'document' &&
          !item.thumbnail &&
          '!bg-surface-control !text-fg-secondary hover:!text-fg-primary'
        "
        :aria-label="`${t('spaces.canvas.revealInCanvas')}: ${item.title}`"
        :title="t('spaces.canvas.revealInCanvas')"
        @click.stop="emit('locate')"
      >
        <LocateFixed class="size-2.5" :stroke-width="1.8" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.context-print-item {
  contain: layout style;
  transform: rotate(var(--stack-tilt, 0deg)) translate3d(0, 0, 0);
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.context-print-item:hover,
.context-print-item:focus-within {
  z-index: 20;
  transform: rotate(0deg) translate3d(5px, -2px, 0) scale(1.035);
}
</style>
