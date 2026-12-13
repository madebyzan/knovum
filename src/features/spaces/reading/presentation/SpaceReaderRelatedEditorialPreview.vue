<script setup lang="ts">
import { AudioLines, Globe2 } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import type { EditorialRelatedNodePreview } from "../related-node-preview-projection";

const AUDIO_WAVEFORM_BAR_HEIGHTS_PERCENT = [38, 66, 48, 92, 74, 100, 56, 80, 42] as const;

defineProps<{
  preview: EditorialRelatedNodePreview;
}>();

const emit = defineEmits<{
  open: [event: MouseEvent];
}>();

const { t } = useI18n();
</script>

<template>
  <button
    type="button"
    class="block w-full cursor-pointer bg-surface-panel text-left transition-colors duration-150 hover:bg-surface-muted/45 focus-visible:outline-2 focus-visible:outline-stroke-focus"
    :aria-label="preview.title"
    @click="emit('open', $event)"
  >
    <!-- Text-only website preview: favicon, host, title, and excerpt -->
    <div v-if="preview.variant === 'website'" class="px-2.5 py-2">
      <div class="mb-1 flex items-center gap-1.5 text-[9.5px] text-fg-tertiary">
        <span
          class="grid size-3.5 shrink-0 place-items-center overflow-hidden rounded-[4px] bg-surface-control ring-1 ring-black/[0.05] dark:ring-white/[0.08]"
        >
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
        <span class="truncate font-medium tracking-[-0.01em]">
          {{ preview.domainLabel ?? t("spaces.nodeTypes.website") }}
        </span>
      </div>
      <p class="line-clamp-2 text-[11px] leading-[1.36] font-medium tracking-[-0.01em] text-fg-primary">
        {{ preview.title }}
      </p>
      <p v-if="preview.excerpt" class="mt-1 line-clamp-2 text-[9.5px] leading-[1.42] text-fg-secondary">
        {{ preview.excerpt }}
      </p>
    </div>

    <!-- Acoustic audio preview: icon, restrained micro-waveform, duration, title, and transcript excerpt -->
    <div v-else-if="preview.variant === 'audio'" class="px-2.5 py-2">
      <div class="mb-1.5 flex items-center justify-between gap-1">
        <div class="flex min-w-0 items-center gap-1.5">
          <span
            class="grid size-4 shrink-0 place-items-center rounded-[5px] bg-surface-control text-fg-secondary ring-1 ring-black/[0.05] dark:ring-white/[0.08]"
          >
            <AudioLines class="size-2.5" :stroke-width="1.8" />
          </span>
          <span aria-hidden="true" class="flex h-2.5 items-center gap-[2px]">
            <span
              v-for="(barHeight, index) in AUDIO_WAVEFORM_BAR_HEIGHTS_PERCENT"
              :key="index"
              class="w-[1.5px] rounded-full bg-fg-tertiary/45"
              :style="{ height: `${barHeight}%` }"
            />
          </span>
        </div>
        <span
          v-if="preview.durationLabel"
          class="shrink-0 text-[9px] font-medium text-fg-tertiary tabular-nums transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0"
        >
          {{ preview.durationLabel }}
        </span>
      </div>
      <p class="line-clamp-1 text-[11px] leading-[1.36] font-medium tracking-[-0.01em] text-fg-primary">
        {{ preview.title }}
      </p>
      <p v-if="preview.excerpt" class="mt-1 line-clamp-2 text-[9.5px] leading-[1.42] text-fg-secondary">
        {{ preview.excerpt }}
      </p>
    </div>

    <!-- Compact document / note / code preview: title + matched excerpt -->
    <div v-else class="px-2.5 py-2">
      <p class="line-clamp-2 text-[11px] leading-[1.38] font-medium tracking-[-0.01em] text-fg-primary">
        {{ preview.title }}
      </p>
      <p
        v-if="preview.excerpt"
        class="mt-1 line-clamp-2"
        :class="
          preview.excerptKind === 'code'
            ? 'rounded-[5px] bg-surface-muted px-1.5 py-1 font-mono text-[9px] leading-[1.38] text-fg-secondary ring-1 ring-black/[0.045] dark:ring-white/[0.07]'
            : 'text-[9.5px] leading-[1.42] text-fg-secondary'
        "
      >
        {{ preview.excerpt }}
      </p>
    </div>
  </button>
</template>
