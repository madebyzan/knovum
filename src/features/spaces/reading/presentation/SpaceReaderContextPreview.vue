<script setup lang="ts">
import { Globe, LocateFixed, Play } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { ReaderContextRailItem } from "./use-reader-context-rail";

defineProps<{
  item: ReaderContextRailItem;
  index: number;
}>();

const emit = defineEmits<{
  open: [event: MouseEvent];
  locate: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    class="group pointer-events-auto relative shrink-0 overflow-hidden rounded-[14px] border border-stroke-divider/70 bg-surface-panel/95 shadow-sm backdrop-blur-sm transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/rail:opacity-75 hover:z-10 hover:!opacity-100 hover:translate-x-1 hover:scale-[1.015] hover:border-stroke-strong/65 hover:shadow-md"
    :style="{ '--stagger-delay': `${Math.min(index * 24, 140)}ms` }"
  >
    <!-- Pure full-bleed gallery image card: zero bottom text bar -->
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
        class="size-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.035]"
        loading="lazy"
        decoding="async"
      />
      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/72 via-black/30 to-transparent px-2.5 pt-7 pb-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        <p class="truncate text-[11px] font-medium text-white drop-shadow-2xs">{{ item.title }}</p>
        <p v-if="item.relationLabel" class="truncate text-[10px] text-white/75">{{ item.relationLabel }}</p>
      </div>
    </button>

    <!-- Full-bleed cinematic video card: frosted play/duration badge, hover title veil -->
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
        class="size-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]"
        loading="lazy"
        decoding="async"
      />
      <span
        class="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/58 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums backdrop-blur-md transition-opacity duration-150 group-hover:opacity-0"
      >
        <Play class="size-2.5 fill-current" />
        <span v-if="item.durationLabel">{{ item.durationLabel }}</span>
      </span>
      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/38 to-transparent px-2.5 pt-8 pb-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        <p class="truncate text-[11px] font-medium text-white drop-shadow-2xs">{{ item.title }}</p>
        <p class="truncate text-[10px] text-white/75 tabular-nums">
          {{ item.durationLabel ?? item.kindLabel }}
          <template v-if="item.relationLabel"> · {{ item.relationLabel }}</template>
        </p>
      </div>
    </button>

    <!-- Full-bleed website cover card: dark editorial vignette with crisp domain + title -->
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
        class="size-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.035]"
        loading="lazy"
        decoding="async"
      />
      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/84 via-black/48 to-transparent px-2.5 pt-8 pb-2"
      >
        <div v-if="item.domainLabel" class="flex items-center gap-1 text-[10px] text-white/75">
          <Globe class="size-2.5 shrink-0" :stroke-width="1.75" />
          <span class="truncate">{{ item.domainLabel }}</span>
        </div>
        <p class="truncate text-[11px] font-medium text-white drop-shadow-2xs">{{ item.title }}</p>
      </div>
    </button>

    <!-- Editorial mini paper-sheet card for Markdown / Note / PDF / File / Audio -->
    <button
      v-else
      type="button"
      class="block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
      @click="emit('open', $event)"
    >
      <div
        v-if="item.thumbnail"
        class="aspect-[16/9] w-full overflow-hidden border-b border-stroke-divider/50 bg-surface-muted/40"
      >
        <img
          :src="item.thumbnail"
          :alt="item.title"
          class="size-full object-cover object-top transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
          loading="lazy"
          decoding="async"
        />
      </div>
      <div class="space-y-1 px-3 py-2.5">
        <div class="flex items-center gap-1.5">
          <component
            :is="nodeIcon(item.kind)"
            class="size-3 shrink-0 text-fg-tertiary"
            :stroke-width="1.65"
          />
          <span class="min-w-0 flex-1 truncate text-[11.5px] font-medium text-fg-primary">
            {{ item.title }}
          </span>
        </div>
        <p v-if="item.excerpt" class="line-clamp-2 text-[10.5px] leading-relaxed text-fg-tertiary">
          {{ item.excerpt }}
        </p>
        <p v-else class="truncate text-[10px] text-fg-tertiary">
          {{ item.kindLabel }}
          <template v-if="item.relationLabel"> · {{ item.relationLabel }}</template>
        </p>
      </div>
    </button>

    <!-- Tactile locate-on-canvas action revealed on hover -->
    <button
      type="button"
      class="absolute top-2 right-2 z-10 grid size-6 cursor-pointer place-items-center rounded-full border border-white/25 bg-black/45 text-white opacity-0 shadow-xs backdrop-blur-md transition-all duration-150 group-hover:opacity-100 hover:scale-105 hover:bg-black/68 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :class="
        item.variant === 'document' &&
        !item.thumbnail &&
        '!border-stroke-divider/80 !bg-surface-panel/92 !text-fg-secondary hover:!text-fg-primary'
      "
      :aria-label="`${t('spaces.canvas.revealInCanvas')}: ${item.title}`"
      :title="t('spaces.canvas.revealInCanvas')"
      @click.stop="emit('locate')"
    >
      <LocateFixed class="size-3" :stroke-width="1.7" />
    </button>
  </div>
</template>
