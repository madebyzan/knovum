<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { useVirtualizer } from "@tanstack/vue-virtual";
import { computed, useTemplateRef, watch, type ComponentPublicInstance } from "vue";
import { useI18n } from "vue-i18n";

import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import SpaceReaderRelatedPreview from "./SpaceReaderRelatedPreview.vue";
import { useReaderRelatedRail, type RelatedNodePreview } from "./use-reader-related-rail";

const PREVIEW_WIDTH_PX = 132;
const PREVIEW_GAP_PX = 10;
const WIDE_PREVIEW_HEIGHT_PX = Math.round((PREVIEW_WIDTH_PX * 10) / 16);
const DOCUMENT_PREVIEW_HEIGHT_PX = 50;

const props = defineProps<{
  nodeId: string | undefined;
}>();

const { t } = useI18n();
const rail = useReaderRelatedRail(() => props.nodeId);
const scrollerRef = useTemplateRef<HTMLDivElement>("scroller");

function estimatePreviewHeight(preview: RelatedNodePreview | undefined): number {
  if (!preview) return DOCUMENT_PREVIEW_HEIGHT_PX;
  if (preview.variant === "image") return Math.round(PREVIEW_WIDTH_PX / (preview.aspectRatio ?? 1));
  if (preview.variant === "video" || preview.variant === "website") return WIDE_PREVIEW_HEIGHT_PX;
  return DOCUMENT_PREVIEW_HEIGHT_PX;
}

const virtualizer = useVirtualizer<HTMLDivElement, HTMLElement>(
  computed(() => {
    const previews = rail.relatedNodes.value;
    return {
      count: previews.length,
      getScrollElement: () => scrollerRef.value,
      getItemKey: (index: number) => previews[index]?.id ?? index,
      estimateSize: (index: number) => estimatePreviewHeight(previews[index]),
      gap: PREVIEW_GAP_PX,
      overscan: 4,
      paddingStart: 6,
      paddingEnd: 36,
    };
  }),
);

const virtualRows = computed(() => {
  const previews = rail.relatedNodes.value;
  return virtualizer.value.getVirtualItems().flatMap((virtualItem) => {
    const preview = previews[virtualItem.index];
    return preview ? [{ virtualItem, preview }] : [];
  });
});

const totalSize = computed(() => virtualizer.value.getTotalSize());

function measurePreview(element: Element | ComponentPublicInstance | null) {
  if (element === null || element instanceof HTMLElement) {
    virtualizer.value.measureElement(element);
  }
}

watch(
  () => props.nodeId,
  () => {
    scrollerRef.value?.scrollTo({ top: 0 });
  },
);
</script>

<template>
  <aside
    v-if="rail.hasRelatedNodes.value"
    data-reader-context-rail
    class="pointer-events-none absolute top-0 bottom-0 left-0 z-20 flex flex-col select-none"
  >
    <Transition name="rail-state" mode="out-in">
      <!-- Quiet in-place collapsed handle anchored to the reader seam -->
      <button
        v-if="rail.collapsed.value"
        key="collapsed"
        type="button"
        class="rail-handle group/handle pointer-events-auto mt-2.5 ml-2.5 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg bg-surface-panel px-2 text-[11px] font-medium text-fg-secondary shadow-[0_1px_3px_rgba(15,23,42,0.06),0_3px_10px_-3px_rgba(15,23,42,0.08)] ring-1 ring-black/[0.06] hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus dark:ring-white/[0.1]"
        :aria-label="t('spaces.knowledge.related.title')"
        :title="t('spaces.knowledge.related.title')"
        @click="rail.collapsed.value = false"
      >
        <span v-if="rail.peekThumbnails.value.length" class="flex items-center -space-x-1.5">
          <img
            v-for="(src, idx) in rail.peekThumbnails.value"
            :key="src"
            :src="src"
            alt=""
            class="size-4 rounded-[4px] object-cover ring-[1.5px] ring-surface-panel"
            :class="idx === 0 ? 'z-10' : ''"
            loading="lazy"
            decoding="async"
          />
        </span>
        <span v-else class="text-fg-tertiary">{{ t("spaces.inspector.reader.contextRelated") }}</span>
        <span class="text-fg-tertiary tabular-nums">{{ rail.totalCount.value }}</span>
        <ChevronRight
          class="size-3 shrink-0 text-fg-tertiary transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/handle:translate-x-0.5 group-hover/handle:text-fg-primary"
          :stroke-width="1.75"
        />
      </button>

      <!-- Virtualized 132px editorial gallery rail with systematic top/bottom & canvas-edge fade -->
      <div v-else key="expanded" class="relative flex min-h-0 flex-1 flex-col pt-2.5 pb-14">
        <div
          aria-hidden="true"
          class="rail-edge-veil pointer-events-none absolute inset-y-0 left-0 w-[176px]"
        />

        <div class="pointer-events-auto relative z-10 ml-2.5 flex h-7 w-[132px] items-center justify-between">
          <div class="flex items-center gap-1.5 text-[11px] font-medium tracking-[-0.01em] text-fg-tertiary">
            <span>{{ t("spaces.inspector.reader.contextRelated") }}</span>
            <span aria-hidden="true" class="opacity-45">·</span>
            <span class="tabular-nums">{{ rail.totalCount.value }}</span>
          </div>
          <button
            type="button"
            class="grid size-5 shrink-0 cursor-pointer place-items-center rounded-md text-fg-tertiary transition-colors duration-150 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
            :aria-label="t('common.collapse')"
            :title="t('common.collapse')"
            @click="rail.collapsed.value = true"
          >
            <ChevronLeft class="size-3.5" :stroke-width="1.75" />
          </button>
        </div>

        <div class="relative z-10 mt-1 flex min-h-0 w-[152px] flex-1 flex-col">
          <UiScrollEdgeFade surface="canvas" top-class="h-4" bottom-class="h-12" />
          <div
            ref="scroller"
            class="pointer-events-auto min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-2.5 [&::-webkit-scrollbar]:hidden"
            @wheel.stop
          >
            <div class="relative w-[132px] shrink-0" :style="{ height: `${totalSize}px` }">
              <div
                v-for="{ virtualItem, preview } in virtualRows"
                :key="preview.id"
                :ref="measurePreview"
                :data-index="virtualItem.index"
                class="absolute top-0 left-0 w-[132px] focus-within:z-20 hover:z-20"
                :style="{ transform: `translate3d(0, ${virtualItem.start}px, 0)` }"
              >
                <SpaceReaderRelatedPreview
                  :preview="preview"
                  @open="rail.openRelatedNode(preview, $event)"
                  @locate="rail.locateRelatedNode(preview.node.id)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </aside>
</template>

<style scoped>
.rail-edge-veil {
  background: linear-gradient(
    to right,
    var(--color-surface-canvas) 0%,
    color-mix(in oklch, var(--color-surface-canvas) 95%, transparent) 72%,
    color-mix(in oklch, var(--color-surface-canvas) 62%, transparent) 88%,
    transparent 100%
  );
}

.rail-handle {
  transform: translate3d(0, 0, 0);
  transition:
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
    color 150ms ease;
}

.rail-handle:hover {
  transform: translate3d(2px, 0, 0);
}

.rail-handle:active {
  transform: translate3d(0, 0, 0) scale(0.97);
  transition-duration: 100ms;
}

.rail-state-enter-active {
  transform-origin: top left;
  transition:
    opacity 220ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-state-leave-active {
  transform-origin: top left;
  transition:
    opacity 150ms cubic-bezier(0.4, 0, 1, 1),
    transform 170ms cubic-bezier(0.4, 0, 1, 1);
}

.rail-state-enter-from {
  opacity: 0;
  transform: translate3d(-10px, 0, 0) scale(0.985);
}

.rail-state-leave-to {
  opacity: 0;
  transform: translate3d(-8px, 0, 0) scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .rail-handle,
  .rail-state-enter-active,
  .rail-state-leave-active {
    transition: none;
  }
}
</style>
