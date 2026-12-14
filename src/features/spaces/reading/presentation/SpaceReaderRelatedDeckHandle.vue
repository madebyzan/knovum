<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { isVisualRelatedNodePreview, type RelatedNodePreview } from "../related-node-preview-projection";

const MAX_DECK_PREVIEWS = 3;

const props = defineProps<{
  previews: readonly RelatedNodePreview[];
  visible: boolean;
}>();

const emit = defineEmits<{
  open: [];
}>();

const { t } = useI18n();

interface DeckPreviewLayer {
  readonly id: string;
  readonly slot: 0 | 1 | 2;
  readonly thumbnail: string | undefined;
  readonly darkBackdrop: boolean;
}

/** Up to 3 real related previews ordered back-to-front so the top layer sits closest to the reader. */
const deckLayers = computed<readonly DeckPreviewLayer[]>(() => {
  const visiblePreviews = props.previews.slice(0, MAX_DECK_PREVIEWS);
  const slotOffset = MAX_DECK_PREVIEWS - visiblePreviews.length;
  return visiblePreviews
    .map((preview, index) => {
      const slot = Math.min(2, slotOffset + (visiblePreviews.length - 1 - index)) as 0 | 1 | 2;
      return {
        id: preview.id,
        slot,
        thumbnail: isVisualRelatedNodePreview(preview) ? preview.thumbnail : undefined,
        darkBackdrop: preview.variant === "video",
      };
    })
    .toReversed();
});
</script>

<template>
  <button
    type="button"
    class="deck-handle group absolute top-1/2 left-0 z-20 flex h-24 w-12 -translate-y-1/2 cursor-pointer items-center focus-visible:outline-none"
    :class="visible ? 'deck-handle-visible' : 'deck-handle-hidden'"
    :tabindex="visible ? 0 : -1"
    :aria-hidden="!visible"
    :aria-label="t('spaces.knowledge.related.title')"
    :title="t('spaces.inspector.reader.contextRelated')"
    @click="emit('open')"
  >
    <span class="deck-stack relative block h-[50px] w-9">
      <span
        v-for="layer in deckLayers"
        :key="layer.id"
        class="deck-layer absolute inset-0 overflow-hidden rounded-[6px] border border-stroke-default ring-1 ring-white/75 ring-inset dark:ring-white/10"
        :class="[`deck-slot-${layer.slot}`, layer.darkBackdrop ? 'bg-neutral-900' : 'bg-surface-document']"
      >
        <img
          v-if="layer.thumbnail"
          :src="layer.thumbnail"
          alt=""
          class="size-full object-cover object-top"
          loading="lazy"
          decoding="async"
        />
        <!-- Miniature tactile index lines for text / note / document previews -->
        <span v-else class="flex size-full flex-col justify-start gap-1.5 px-1.5 pt-2">
          <span class="block h-[3px] w-4/5 rounded-full bg-fg-primary/30" />
          <span class="block h-[2px] w-full rounded-full bg-fg-tertiary/30" />
          <span class="block h-[2px] w-3/4 rounded-full bg-fg-tertiary/25" />
          <span class="block h-[2px] w-2/3 rounded-full bg-fg-tertiary/20" />
        </span>
        <!-- Subtle depth veil on rear layers that lifts as the fan opens -->
        <span
          v-if="layer.slot < 2"
          aria-hidden="true"
          class="deck-veil pointer-events-none absolute inset-0"
          :class="layer.slot === 0 ? 'deck-veil-back' : 'deck-veil-mid'"
        />
      </span>
    </span>
  </button>
</template>

<style scoped>
.deck-handle {
  transition:
    opacity 260ms cubic-bezier(0.16, 1, 0.3, 1),
    translate 340ms cubic-bezier(0.22, 1.12, 0.36, 1);
}

.deck-handle-visible {
  pointer-events: auto;
  opacity: 1;
  translate: 0 -50%;
  transition-delay: 110ms;
}

.deck-handle-hidden {
  pointer-events: none;
  opacity: 0;
  translate: -18px -50%;
  transition-delay: 0ms;
}

.deck-stack {
  translate: -10px 0;
  transition:
    translate 380ms cubic-bezier(0.22, 1.18, 0.36, 1),
    scale 140ms cubic-bezier(0.16, 1, 0.3, 1);
}

.deck-handle:hover .deck-stack,
.deck-handle:focus-visible .deck-stack {
  translate: 1px 0;
}

.deck-handle:active .deck-stack {
  scale: 0.94;
}

.deck-layer {
  transform-origin: bottom left;
  transition:
    translate 440ms cubic-bezier(0.22, 1.2, 0.36, 1),
    rotate 440ms cubic-bezier(0.22, 1.2, 0.36, 1),
    border-color 220ms ease;
}

.deck-veil {
  transition: opacity 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.deck-veil-back {
  background-color: color-mix(in oklch, var(--color-fg-primary) 7%, transparent);
  opacity: 1;
}

.deck-veil-mid {
  background-color: color-mix(in oklch, var(--color-fg-primary) 3.5%, transparent);
  opacity: 1;
}

.deck-handle:hover .deck-veil,
.deck-handle:focus-visible .deck-veil {
  opacity: 0;
}

/* Resting tucked deck: solid opaque layers peeking organically out of the reader seam */
.deck-slot-0 {
  translate: -2px -2px;
  rotate: -7deg;
}

.deck-slot-1 {
  translate: 0px 0px;
  rotate: -1.5deg;
}

.deck-slot-2 {
  translate: 2px 2px;
  rotate: 3deg;
}

/* Hover fan-out: layers spread smoothly on pointer entry */
.deck-handle:hover .deck-slot-0,
.deck-handle:focus-visible .deck-slot-0 {
  translate: 1px -9px;
  rotate: -19deg;
  border-color: var(--color-stroke-strong);
}

.deck-handle:hover .deck-slot-1,
.deck-handle:focus-visible .deck-slot-1 {
  translate: 5px -1px;
  rotate: -3deg;
  border-color: var(--color-stroke-strong);
}

.deck-handle:hover .deck-slot-2,
.deck-handle:focus-visible .deck-slot-2 {
  translate: 10px 6px;
  rotate: 11deg;
  border-color: var(--color-stroke-default-hover);
}

@media (prefers-reduced-motion: reduce) {
  .deck-handle,
  .deck-stack,
  .deck-layer,
  .deck-veil {
    transition: none;
  }
}
</style>
