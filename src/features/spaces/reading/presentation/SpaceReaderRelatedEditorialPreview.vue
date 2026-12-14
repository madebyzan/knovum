<script setup lang="ts">
import { AudioLines, Code2, FileText, Globe2 } from "@lucide/vue";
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
    class="block w-full cursor-pointer bg-surface-document text-left transition-colors duration-120 hover:bg-surface-muted/50 focus-visible:outline-2 focus-visible:outline-stroke-focus"
    :aria-label="preview.title"
    @click="emit('open', $event)"
  >
    <div v-if="preview.variant === 'website'" class="px-2 py-2">
      <div class="mb-1 flex items-center gap-1 text-[9px] text-fg-tertiary">
        <span
          class="grid size-3.5 shrink-0 place-items-center overflow-hidden rounded-[3px] border border-stroke-divider bg-surface-muted"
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
      <p class="line-clamp-2 text-[11px] leading-[1.35] font-medium tracking-[-0.01em] text-fg-primary">
        {{ preview.title }}
      </p>
      <p v-if="preview.excerpt" class="mt-1 line-clamp-2 text-[9.5px] leading-[1.4] text-fg-secondary">
        {{ preview.excerpt }}
      </p>
    </div>

    <div v-else-if="preview.variant === 'audio'" class="px-2 py-2">
      <div class="mb-1 flex items-center justify-between gap-1">
        <div class="flex min-w-0 items-center gap-1">
          <span
            class="grid size-3.5 shrink-0 place-items-center rounded-[4px] border border-stroke-divider bg-surface-muted text-fg-secondary"
          >
            <AudioLines class="size-2.5" :stroke-width="1.8" />
          </span>
          <span aria-hidden="true" class="flex h-2.5 items-center gap-[1.5px]">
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
          class="shrink-0 text-[9px] font-medium text-fg-tertiary tabular-nums group-focus-within:opacity-0 group-hover:opacity-0"
        >
          {{ preview.durationLabel }}
        </span>
      </div>
      <p class="line-clamp-1 text-[11px] leading-[1.35] font-medium tracking-[-0.01em] text-fg-primary">
        {{ preview.title }}
      </p>
      <p v-if="preview.excerpt" class="mt-1 line-clamp-2 text-[9.5px] leading-[1.4] text-fg-secondary">
        {{ preview.excerpt }}
      </p>
    </div>

    <div v-else class="px-2 py-2">
      <div class="mb-1 flex items-center gap-1 text-[9px] font-medium text-fg-tertiary">
        <Code2 v-if="preview.excerptKind === 'code'" class="size-2.5 shrink-0" :stroke-width="1.8" />
        <FileText v-else class="size-2.5 shrink-0" :stroke-width="1.75" />
        <span class="truncate">{{ t(`spaces.nodeTypes.${preview.kind}`) }}</span>
      </div>
      <p class="line-clamp-2 text-[11px] leading-[1.35] font-medium tracking-[-0.01em] text-fg-primary">
        {{ preview.title }}
      </p>
      <p
        v-if="preview.excerpt"
        class="mt-1 line-clamp-2"
        :class="
          preview.excerptKind === 'code'
            ? 'rounded-[4px] border border-stroke-divider bg-surface-muted/85 px-1.5 py-1 font-mono text-[9px] leading-[1.38] text-fg-secondary'
            : 'text-[9.5px] leading-[1.4] text-fg-secondary'
        "
      >
        {{ preview.excerpt }}
      </p>
    </div>
  </button>
</template>
