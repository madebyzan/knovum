<script setup lang="ts">
import { ChevronLeft, ChevronRight, Layers2 } from "@lucide/vue";
import { nextTick, onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import SpaceReaderRelatedPreview from "./SpaceReaderRelatedPreview.vue";
import { useReaderRelatedRail } from "./use-reader-related-rail";

const EDGE_FADE_THRESHOLD_PX = 4;

const props = defineProps<{
  nodeId: string | undefined;
}>();

const { t } = useI18n();
const rail = useReaderRelatedRail(() => props.nodeId);
const scrollerRef = useTemplateRef<HTMLDivElement>("scroller");
const contentRef = useTemplateRef<HTMLDivElement>("content");

const canScrollUp = shallowRef(false);
const canScrollDown = shallowRef(false);

let resizeObserver: ResizeObserver | undefined;
let edgeSyncFrame: number | undefined;

function readScrollEdges() {
  const el = scrollerRef.value;
  if (!el) {
    canScrollUp.value = false;
    canScrollDown.value = false;
    return;
  }
  const nextUp = el.scrollTop > EDGE_FADE_THRESHOLD_PX;
  const nextDown = el.scrollTop + el.clientHeight < el.scrollHeight - EDGE_FADE_THRESHOLD_PX;
  if (canScrollUp.value !== nextUp) canScrollUp.value = nextUp;
  if (canScrollDown.value !== nextDown) canScrollDown.value = nextDown;
}

function scheduleScrollEdgeSync() {
  if (edgeSyncFrame !== undefined) return;
  edgeSyncFrame = requestAnimationFrame(() => {
    edgeSyncFrame = undefined;
    readScrollEdges();
  });
}

function cancelPendingEdgeSync() {
  if (edgeSyncFrame === undefined) return;
  cancelAnimationFrame(edgeSyncFrame);
  edgeSyncFrame = undefined;
}

function reconnectObserver() {
  resizeObserver?.disconnect();
  const scroller = scrollerRef.value;
  const content = contentRef.value;
  if (!scroller || !content) {
    readScrollEdges();
    return;
  }
  resizeObserver = new ResizeObserver(scheduleScrollEdgeSync);
  resizeObserver.observe(scroller);
  resizeObserver.observe(content);
  scheduleScrollEdgeSync();
}

watch(
  [scrollerRef, contentRef],
  () => {
    reconnectObserver();
  },
  { flush: "post" },
);

watch(
  () => props.nodeId,
  () => {
    scrollerRef.value?.scrollTo({ top: 0 });
    void nextTick(scheduleScrollEdgeSync);
  },
);

onBeforeUnmount(() => {
  cancelPendingEdgeSync();
  resizeObserver?.disconnect();
});
</script>

<template>
  <template v-if="rail.hasRelatedNodes.value">
    <!-- Collapsed seam tab: flush to top-left reader header datum, zero shadow, zero canvas space taken -->
    <button
      v-if="rail.collapsed.value"
      type="button"
      data-reader-context-rail
      class="group absolute top-0 left-0 z-20 inline-flex h-(--knovum-titlebar-height) cursor-pointer items-center gap-1 rounded-br-lg border-r border-b border-(--knovum-window-border-color) bg-surface-panel px-2.5 text-caption font-medium text-fg-secondary transition-colors duration-120 select-none hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :aria-label="t('spaces.knowledge.related.title')"
      :title="t('spaces.knowledge.related.title')"
      @click="rail.collapsed.value = false"
    >
      <Layers2 class="size-3.5 shrink-0 text-fg-tertiary group-hover:text-fg-primary" :stroke-width="1.65" />
      <span class="tabular-nums">{{ rail.totalCount.value }}</span>
      <ChevronRight
        class="size-3 shrink-0 text-fg-tertiary group-hover:text-fg-primary"
        :stroke-width="1.75"
      />
    </button>

    <!-- Docked 132px filmstrip rail beside the canvas (never overlaps Konva <canvas>) -->
    <aside
      v-else
      data-reader-context-rail
      class="flex h-full w-[132px] shrink-0 flex-col border-r border-(--knovum-window-border-color) bg-surface-canvas select-none"
    >
      <header
        class="flex h-(--knovum-titlebar-height) shrink-0 items-center justify-between gap-1 border-b border-(--knovum-window-border-color) bg-surface-panel px-2.5"
      >
        <div class="flex min-w-0 items-baseline gap-1">
          <span class="truncate text-caption font-medium text-fg-primary">
            {{ t("spaces.inspector.reader.contextRelated") }}
          </span>
          <span class="shrink-0 text-caption-sm font-medium text-fg-tertiary tabular-nums">
            {{ rail.totalCount.value }}
          </span>
        </div>
        <UiIconButton
          :label="t('common.collapse')"
          size="sm"
          class="size-6 shrink-0"
          @click="rail.collapsed.value = true"
        >
          <ChevronLeft class="size-3.5" :stroke-width="1.65" />
        </UiIconButton>
      </header>

      <div class="relative flex min-h-0 flex-1 flex-col">
        <div
          aria-hidden="true"
          class="rail-scroll-fade rail-scroll-fade-top pointer-events-none absolute inset-x-0 top-0 z-10 h-4"
          :class="canScrollUp ? 'opacity-100' : 'opacity-0'"
        />
        <div
          ref="scroller"
          class="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-2 py-2 [&::-webkit-scrollbar]:hidden"
          @scroll.passive="scheduleScrollEdgeSync"
          @wheel.stop
        >
          <div ref="content" class="flex flex-col gap-2">
            <SpaceReaderRelatedPreview
              v-for="preview in rail.relatedNodes.value"
              :key="preview.id"
              :preview="preview"
              @open="rail.openRelatedNode(preview, $event)"
              @locate="rail.locateRelatedNode(preview.node.id)"
            />
          </div>
        </div>
        <div
          aria-hidden="true"
          class="rail-scroll-fade rail-scroll-fade-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 h-6"
          :class="canScrollDown ? 'opacity-100' : 'opacity-0'"
        />
      </div>
    </aside>
  </template>
</template>

<style scoped>
.rail-scroll-fade {
  transition: opacity 150ms ease;
}

.rail-scroll-fade-top {
  background: linear-gradient(to bottom, var(--color-surface-canvas) 0%, transparent 100%);
}

.rail-scroll-fade-bottom {
  background: linear-gradient(to top, var(--color-surface-canvas) 0%, transparent 100%);
}

@media (prefers-reduced-motion: reduce) {
  .rail-scroll-fade {
    transition: none;
  }
}
</style>
