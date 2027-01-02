<script setup lang="ts">
import { AudioLines, Globe } from "@lucide/vue";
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
    class="block w-full cursor-pointer bg-surface-document text-left transition-colors duration-240 ease-out group-hover:bg-surface-muted/75 focus-visible:outline-2 focus-visible:outline-stroke-focus active:bg-surface-control"
    :aria-label="preview.title"
    @click="emit('open', $event)"
  >
    <div v-if="preview.variant === 'website'" class="px-2.5 py-2">
      <div class="mb-1 flex items-center gap-1.5 text-[9.5px] text-fg-tertiary">
        <span
          class="grid size-3.5 shrink-0 place-items-center overflow-hidden rounded-[4px] border border-stroke-divider bg-surface-muted"
        >
          <img
            v-if="preview.favicon"
            :src="preview.favicon"
            alt=""
            class="size-2.5 object-contain"
            loading="lazy"
            decoding="async"
          />
          <Globe v-else class="size-2.5 text-fg-tertiary" :stroke-width="1.75" />
        </span>
        <span class="truncate font-medium">
          {{ preview.domainLabel ?? t("spaces.nodeTypes.website") }}
        </span>
      </div>
      <p class="line-clamp-2 text-[11px] leading-[1.36] font-medium tracking-[-0.012em] text-fg-primary">
        {{ preview.title }}
      </p>
      <p
        v-if="preview.excerpt"
        class="mt-1 line-clamp-2 text-[10px] leading-[1.44] text-fg-tertiary transition-colors duration-240 ease-out group-hover:text-fg-secondary"
      >
        {{ preview.excerpt }}
      </p>
    </div>

    <div v-else-if="preview.variant === 'audio'" class="px-2.5 py-2">
      <div class="mb-1.5 flex items-center justify-between gap-1">
        <div class="flex min-w-0 items-center gap-1.5">
          <span
            class="grid size-4 shrink-0 place-items-center rounded-[4px] border border-stroke-divider bg-surface-muted text-fg-secondary"
          >
            <AudioLines class="size-2.5" :stroke-width="1.75" />
          </span>
          <span aria-hidden="true" class="flex h-2.5 items-center gap-[1.5px]">
            <span
              v-for="(barHeight, index) in AUDIO_WAVEFORM_BAR_HEIGHTS_PERCENT"
              :key="index"
              class="audio-wave-bar w-[1.5px] rounded-full bg-fg-tertiary/45"
              :style="{ height: `${barHeight}%` }"
            />
          </span>
        </div>
        <span
          v-if="preview.durationLabel"
          class="shrink-0 text-[9px] font-medium text-fg-tertiary tabular-nums transition-opacity duration-200 ease-out group-focus-within:opacity-0 group-hover:opacity-0"
        >
          {{ preview.durationLabel }}
        </span>
      </div>
      <p class="line-clamp-1 text-[11px] leading-[1.36] font-medium tracking-[-0.012em] text-fg-primary">
        {{ preview.title }}
      </p>
      <p
        v-if="preview.excerpt"
        class="mt-1 line-clamp-2 text-[10px] leading-[1.44] text-fg-tertiary transition-colors duration-240 ease-out group-hover:text-fg-secondary"
      >
        {{ preview.excerpt }}
      </p>
    </div>

    <!-- Grounded editorial paper preview: clean title/excerpt hierarchy, tactile surface warmth on hover -->
    <div v-else class="px-2.5 py-2">
      <p class="line-clamp-2 text-[11px] leading-[1.38] font-medium tracking-[-0.012em] text-fg-primary">
        {{ preview.title }}
      </p>
      <p
        v-if="preview.excerpt"
        class="mt-1 line-clamp-2 transition-colors duration-240 ease-out"
        :class="
          preview.excerptKind === 'code'
            ? 'rounded-[4px] border border-stroke-divider bg-surface-muted/85 px-1.5 py-1 font-mono text-[9px] leading-[1.38] text-fg-secondary'
            : 'text-[10px] leading-[1.44] text-fg-tertiary group-hover:text-fg-secondary'
        "
      >
        {{ preview.excerpt }}
      </p>
    </div>
  </button>
</template>

<style scoped>
.audio-wave-bar {
  transform-origin: center;
  transition:
    scale var(--knovum-motion-panel) var(--ease-standard),
    background-color var(--knovum-motion-base) var(--ease-standard);
}

.group:hover .audio-wave-bar:nth-child(3n + 1) {
  scale: 1 1.24;
  background-color: var(--color-fg-accent);
}

.group:hover .audio-wave-bar:nth-child(3n + 2) {
  scale: 1 0.8;
  background-color: color-mix(in oklch, var(--color-fg-accent) 60%, transparent);
}

.group:hover .audio-wave-bar:nth-child(3n) {
  scale: 1 1.12;
  background-color: color-mix(in oklch, var(--color-fg-accent) 82%, transparent);
}

@media (prefers-reduced-motion: reduce) {
  .audio-wave-bar {
    transition: none;
  }
}
</style>
