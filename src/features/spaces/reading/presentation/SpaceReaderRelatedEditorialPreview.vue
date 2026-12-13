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
    class="block w-full cursor-pointer bg-surface-panel text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
    :aria-label="preview.title"
    @click="emit('open', $event)"
  >
    <!-- Text-only website preview: favicon, host, title, and excerpt -->
    <div v-if="preview.variant === 'website'" class="px-2 py-1.5">
      <div class="mb-1 flex items-center gap-1 text-[9.5px] text-fg-tertiary">
        <span
          class="grid size-3.5 shrink-0 place-items-center overflow-hidden rounded-[3px] bg-surface-control"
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
        <span class="truncate font-medium">
          {{ preview.domainLabel ?? t("spaces.nodeTypes.website") }}
        </span>
      </div>
      <p class="line-clamp-2 text-[10.5px] leading-[1.35] font-medium text-fg-primary">
        {{ preview.title }}
      </p>
      <p v-if="preview.excerpt" class="mt-0.5 line-clamp-2 text-[9.5px] leading-[1.4] text-fg-secondary">
        {{ preview.excerpt }}
      </p>
    </div>

    <!-- Acoustic audio preview: icon, restrained micro-waveform, duration, title, and transcript excerpt -->
    <div v-else-if="preview.variant === 'audio'" class="px-2 py-1.5">
      <div class="mb-1 flex items-center justify-between gap-1">
        <div class="flex min-w-0 items-center gap-1.5">
          <span
            class="grid size-3.5 shrink-0 place-items-center rounded-[4px] bg-surface-control text-fg-secondary"
          >
            <AudioLines class="size-2.5" :stroke-width="1.8" />
          </span>
          <span aria-hidden="true" class="flex h-2.5 items-center gap-[2px]">
            <span
              v-for="(barHeight, index) in AUDIO_WAVEFORM_BAR_HEIGHTS_PERCENT"
              :key="index"
              class="w-[1.5px] rounded-full bg-fg-tertiary/40"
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
      <p class="line-clamp-1 text-[10.5px] leading-[1.35] font-medium text-fg-primary">
        {{ preview.title }}
      </p>
      <p v-if="preview.excerpt" class="mt-0.5 line-clamp-2 text-[9.5px] leading-[1.4] text-fg-secondary">
        {{ preview.excerpt }}
      </p>
    </div>

    <!-- Compact document / note / code preview: title + matched excerpt -->
    <div v-else class="px-2 py-1.5">
      <p class="line-clamp-2 text-[10.5px] leading-[1.36] font-medium text-fg-primary">
        {{ preview.title }}
      </p>
      <p
        v-if="preview.excerpt"
        class="mt-0.5 line-clamp-2"
        :class="
          preview.excerptKind === 'code'
            ? 'rounded-[4px] bg-surface-muted px-1.5 py-0.5 font-mono text-[9px] leading-[1.35] text-fg-secondary'
            : 'text-[9.5px] leading-[1.4] text-fg-secondary'
        "
      >
        {{ preview.excerpt }}
      </p>
    </div>
  </button>
</template>
