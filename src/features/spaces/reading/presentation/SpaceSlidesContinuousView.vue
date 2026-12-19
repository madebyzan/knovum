<script setup lang="ts">
import { useTemplateRef } from "vue";

import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import type { PresentationSlideView } from "../slides-deck-projection";
import SpaceSlidesNotesSection from "./SpaceSlidesNotesSection.vue";
import { useVirtualListLayout } from "./use-virtual-list-layout";

const props = defineProps<{
  slides: readonly PresentationSlideView[];
  showNotes: boolean;
  targetSlide?: number | undefined;
  quote?: string | undefined;
}>();

const emit = defineEmits<{ hoverSlide: [slideNumber: number] }>();
const scroller = useTemplateRef<HTMLDivElement>("scroller");

const virtualList = useVirtualListLayout({
  count: () => props.slides.length,
  scroller,
  estimateSize: () => (props.showNotes ? 480 : 380),
  getItemKey: (index) => {
    const slide = props.slides[index];
    return slide ? `${slide.slideNumber}:${slide.images[0]?.src ?? ""}` : index;
  },
  overscan: 4,
  gapPx: 12,
  remeasureKey: () => [props.showNotes, props.slides] as const,
});
const { measureElement: measureSlide, paddingBottom, paddingTop, virtualItems, virtualizer } = virtualList;

function remeasureSlideElement(event: Event) {
  const section = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>("section[data-index]");
  if (section) virtualizer.value.measureElement(section);
}

function scrollToSlide(slideNumber: number) {
  const index = props.slides.findIndex((slide) => slide.slideNumber === slideNumber);
  if (index >= 0) virtualList.scrollToIndex(index, "start", "smooth");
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
