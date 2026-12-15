<script setup lang="ts">
import { useVirtualizer } from "@tanstack/vue-virtual";
import { computed, nextTick, useTemplateRef, watch } from "vue";

import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import type { PresentationSlideView } from "../slides-deck-projection";
import SpaceSlidesNotesSection from "./SpaceSlidesNotesSection.vue";

const props = defineProps<{
  slides: readonly PresentationSlideView[];
  showNotes: boolean;
  targetSlide?: number | undefined;
  quote?: string | undefined;
}>();

const emit = defineEmits<{ hoverSlide: [slideNumber: number] }>();
const scroller = useTemplateRef<HTMLDivElement>("scroller");
let measureEpoch = 0;

const virtualizer = useVirtualizer(
  computed(() => ({
    count: props.slides.length,
    getScrollElement: () => scroller.value,
    estimateSize: () => (props.showNotes ? 480 : 380),
    overscan: 4,
    gap: 12,
  })),
);

const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const paddingTop = computed(() => virtualItems.value[0]?.start ?? 0);
const paddingBottom = computed(() => {
  const items = virtualItems.value;
  if (!items.length) return 0;
  return Math.max(0, virtualizer.value.getTotalSize() - items[items.length - 1]!.end);
});

function measureSlide(el: unknown) {
  if (!(el instanceof HTMLElement) || el.offsetHeight === 0) return;
  const key = `${el.dataset.index}:${measureEpoch}`;
  if (el.dataset.measured === key) return;
  el.dataset.measured = key;
  virtualizer.value.measureElement(el);
}

function remeasureSlideElement(event: Event) {
  const section = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>("section[data-index]");
  if (!section || section.offsetHeight === 0) return;
  delete section.dataset.measured;
  virtualizer.value.measureElement(section);
}

watch([() => props.showNotes, () => props.slides.length], () => {
  measureEpoch += 1;
  void nextTick(() => virtualizer.value.measure());
});

function scrollToSlide(slideNumber: number) {
  const index = props.slides.findIndex((slide) => slide.slideNumber === slideNumber);
  if (index >= 0) virtualizer.value.scrollToIndex(index, { align: "start", behavior: "smooth" });
}

defineExpose({ scrollToSlide });
</script>

<template>
  <div class="relative flex min-h-0 flex-1 overflow-hidden">
    <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto bg-surface-muted px-4 pt-4 pb-10">
      <div class="space-y-3" :style="{ paddingTop: `${paddingTop}px`, paddingBottom: `${paddingBottom}px` }">
        <section
          v-for="vItem in virtualItems"
          :key="slides[vItem.index]!.slideNumber"
          :ref="measureSlide"
          :data-index="vItem.index"
          :data-slide-number="slides[vItem.index]!.slideNumber"
          class="relative scroll-mt-3 overflow-hidden rounded-[4px] border border-stroke-divider/80 bg-surface-raised shadow-panel"
          @mouseenter="emit('hoverSlide', slides[vItem.index]!.slideNumber)"
        >
          <img
            v-if="slides[vItem.index]!.images[0]"
            :src="slides[vItem.index]!.images[0]!.src"
            :alt="`Slide ${vItem.index + 1}`"
            class="block w-full bg-white object-contain"
            decoding="async"
            loading="lazy"
            @load="remeasureSlideElement"
          />
          <span
            data-reader-ignore-selection
            class="pointer-events-none absolute top-2 right-2 rounded-sm bg-black/55 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums select-none"
          >
            {{ vItem.index + 1 }} / {{ slides.length }}
          </span>
          <div
            v-if="
              (!slides[vItem.index]!.images[0] || showNotes) &&
              (slides[vItem.index]!.textBlocks.length || slides[vItem.index]!.ocrPassages.length)
            "
            class="border-t border-stroke-divider/70 px-5 py-4"
          >
            <SpaceSlidesNotesSection
              :slide="slides[vItem.index]!"
              :exact-quote="slides[vItem.index]!.slideNumber === targetSlide ? quote : undefined"
            />
          </div>
        </section>
      </div>
    </div>
    <UiScrollEdgeFade surface="muted" top-class="h-5" bottom-class="h-9" />
  </div>
</template>
