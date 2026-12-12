<script setup lang="ts">
import { AudioLines, Globe2 } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { RelatedNodePreview } from "./related-node-preview-projection";

const AUDIO_WAVEFORM_BARS = [38, 66, 48, 92, 74, 100, 56, 80, 42] as const;

const props = defineProps<{
  preview: RelatedNodePreview;
}>();

const emit = defineEmits<{
  open: [event: MouseEvent];
}>();

const { t } = useI18n();

const kindIcon = computed(() => nodeIcon(props.preview.kind));
const kindLabel = computed(() => props.preview.formatLabel ?? t(`spaces.nodeTypes.${props.preview.kind}`));
</script>

<template>
  <!-- Document / slide cover preview (PDF, PPTX, Office) with crisp hairline separation -->
  <button
    v-if="preview.variant === 'file-cover'"
    type="button"
    class="block w-full cursor-pointer bg-surface-panel text-left transition-colors duration-160 hover:bg-surface-muted/35 focus-visible:outline-2 focus-visible:outline-stroke-focus"
    :aria-label="preview.title"
    @click="emit('open', $event)"
  >
    <div
      class="relative w-full overflow-hidden border-b border-stroke-divider bg-surface-muted/60"
      :style="preview.aspectRatio ? { aspectRatio: String(preview.aspectRatio) } : undefined"
    >
      <img
        :src="preview.thumbnail"
        :alt="preview.title"
        class="rail-card-media size-full object-cover object-top"
        loading="lazy"
        decoding="async"
      />
    </div>
    <div class="px-2.5 py-2">
      <div class="mb-1 flex items-center justify-between gap-1.5 text-[9.5px] font-medium text-fg-tertiary">
        <span class="truncate tracking-[0.02em] uppercase">{{ kindLabel }}</span>
        <span v-if="preview.metaBadge" class="shrink-0 tabular-nums opacity-80">
          {{ preview.metaBadge }}
        </span>
      </div>
      <p class="line-clamp-2 text-[11px] leading-[1.36] font-medium text-fg-primary">
        {{ preview.title }}
      </p>
    </div>
  </button>

  <!-- Website editorial card: clean 1.91:1 OG cover above hairline + favicon/domain/title/excerpt -->
  <button
    v-else-if="preview.variant === 'website'"
    type="button"
    class="block w-full cursor-pointer bg-surface-panel text-left transition-colors duration-160 hover:bg-surface-muted/35 focus-visible:outline-2 focus-visible:outline-stroke-focus"
    :aria-label="preview.title"
    @click="emit('open', $event)"
  >
    <div
      v-if="preview.thumbnail"
      class="relative aspect-[1.91/1] w-full overflow-hidden border-b border-stroke-divider bg-surface-muted/50"
    >
      <img
        :src="preview.thumbnail"
        :alt="preview.title"
        class="rail-card-media size-full object-cover object-center"
        loading="lazy"
        decoding="async"
      />
    </div>
    <div class="px-2.5 py-2">
      <div class="mb-1 flex items-center gap-1.5 text-[10px] text-fg-tertiary">
        <span class="grid size-3.5 shrink-0 place-items-center overflow-hidden rounded-[3px] bg-surface-control">
          <img
            v-if="preview.favicon"
            :src="preview.favicon"
            alt=""
            class="size-2.5 object-contain"
            loading="lazy"
            decoding="async"
          />
          <Globe2 v-else class="size-2.5 text-fg-tertiary" :stroke-width="1.75" />
        </span>
        <span class="truncate font-medium">{{ preview.domainLabel ?? kindLabel }}</span>
      </div>
      <p class="line-clamp-2 text-[11px] leading-[1.36] font-medium text-fg-primary">
        {{ preview.title }}
      </p>
      <p v-if="preview.excerpt" class="mt-1 line-clamp-2 text-[10px] leading-[1.42] text-fg-secondary">
        {{ preview.excerpt }}
      </p>
    </div>
  </button>

  <!-- Acoustic audio card: icon, restrained micro-waveform, duration, title, and transcript excerpt -->
  <button
    v-else-if="preview.variant === 'audio'"
    type="button"
    class="block w-full cursor-pointer bg-surface-panel px-2.5 py-2 text-left transition-colors duration-160 hover:bg-surface-muted/35 focus-visible:outline-2 focus-visible:outline-stroke-focus"
    :aria-label="preview.title"
    @click="emit('open', $event)"
  >
    <div class="mb-1.5 flex items-center justify-between gap-1.5">
      <div class="flex min-w-0 items-center gap-1.5">
        <span class="grid size-4 shrink-0 place-items-center rounded-[4px] bg-surface-control text-fg-secondary">
          <AudioLines class="size-2.5" :stroke-width="1.8" />
        </span>
        <span aria-hidden="true" class="flex h-3 items-center gap-[2px]">
          <span
            v-for="(barHeight, index) in AUDIO_WAVEFORM_BARS"
            :key="index"
            class="w-[1.5px] rounded-full bg-fg-tertiary/40"
            :style="{ height: `${barHeight}%` }"
          />
        </span>
      </div>
      <span
        v-if="preview.durationLabel"
        class="shrink-0 text-[9.5px] font-medium text-fg-tertiary tabular-nums"
      >
        {{ preview.durationLabel }}
      </span>
    </div>
    <p class="line-clamp-1 text-[11px] leading-[1.36] font-medium text-fg-primary">
      {{ preview.title }}
    </p>
    <p v-if="preview.excerpt" class="mt-1 line-clamp-2 text-[10px] leading-[1.42] text-fg-secondary">
      {{ preview.excerpt }}
    </p>
  </button>

  <!-- Editorial document / note / code / file card with type cue and matched excerpt -->
  <button
    v-else
    type="button"
    class="block w-full cursor-pointer bg-surface-panel px-2.5 py-2 text-left transition-colors duration-160 hover:bg-surface-muted/35 focus-visible:outline-2 focus-visible:outline-stroke-focus"
    :aria-label="preview.title"
    @click="emit('open', $event)"
  >
    <div class="mb-1 flex items-center justify-between gap-1.5 text-[10px] text-fg-tertiary">
      <span class="flex min-w-0 items-center gap-1">
        <component
          :is="kindIcon"
          class="size-3 shrink-0"
          :class="preview.kind === 'note' ? 'text-content-amber' : 'text-fg-tertiary'"
          :stroke-width="1.75"
        />
        <span class="truncate font-medium" :class="preview.isCodeExcerpt ? 'font-mono text-[9.5px]' : ''">
          {{ kindLabel }}
        </span>
      </span>
      <span v-if="preview.metaBadge" class="shrink-0 text-[9.5px] tabular-nums opacity-80">
        {{ preview.metaBadge }}
      </span>
    </div>
    <p class="line-clamp-2 text-[11px] leading-[1.36] font-medium text-fg-primary">
      {{ preview.title }}
    </p>
    <p
      v-if="preview.excerpt"
      class="mt-1 line-clamp-2"
      :class="
        preview.isCodeExcerpt
          ? 'rounded-[5px] bg-surface-muted px-1.5 py-1 font-mono text-[9.5px] leading-[1.38] text-fg-secondary'
          : 'text-[10px] leading-[1.42] text-fg-secondary'
      "
    >
      {{ preview.excerpt }}
    </p>
  </button>
</template>
