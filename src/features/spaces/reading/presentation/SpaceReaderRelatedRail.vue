<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { nextTick, onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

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
  <div
    v-if="rail.hasRelatedNodes.value"
    data-reader-context-rail
    class="relative flex h-full shrink-0 select-none"
  >
    <!-- Smoothly sliding docked 128px filmstrip drawer (fixed inner width prevents card squish) -->
    <aside
      class="rail-drawer h-full overflow-hidden bg-surface-canvas"
      :class="
        rail.collapsed.value
          ? 'w-0 border-r-0 opacity-0'
          : 'w-[128px] border-r border-(--knovum-window-border-color) opacity-100'
      "
      :aria-hidden="rail.collapsed.value"
      :inert="rail.collapsed.value"
    >
      <div
        class="rail-drawer-inner flex h-full w-[128px] flex-col"
        :class="rail.collapsed.value ? '-translate-x-2' : 'translate-x-0'"
      >
        <div class="flex shrink-0 items-center justify-between px-2.5 pt-2.5 pb-1">
          <div class="flex min-w-0 items-baseline gap-1">
            <span class="truncate text-[11px] font-medium text-fg-tertiary">
              {{ t("spaces.inspector.reader.contextRelated") }}
            </span>
            <span class="shrink-0 text-[10px] text-fg-tertiary/80 tabular-nums">
              {{ rail.totalCount.value }}
            </span>
          </div>
          <button
            type="button"
            class="grid size-5 shrink-0 cursor-pointer place-items-center rounded text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
            :aria-label="t('common.collapse')"
            :title="t('common.collapse')"
            @click="rail.collapsed.value = true"
          >
            <ChevronLeft class="size-3" :stroke-width="1.75" />
          </button>
        </div>

        <div class="relative flex min-h-0 flex-1 flex-col">
          <div
            aria-hidden="true"
            class="rail-scroll-fade rail-scroll-fade-top pointer-events-none absolute inset-x-0 top-0 z-10 h-4"
            :class="canScrollUp ? 'opacity-100' : 'opacity-0'"
          />
          <div
            ref="scroller"
            class="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-2 pt-1 pb-4 [&::-webkit-scrollbar]:hidden"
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
      </div>
    </aside>

    <!-- Whisper-quiet flush seam pull-tab centered on the divider when collapsed -->
    <button
      type="button"
      class="rail-seam-handle group absolute top-1/2 left-0 z-20 flex w-[22px] -translate-y-1/2 cursor-pointer flex-col items-center justify-center gap-1 rounded-r-md border border-l-0 border-stroke-default bg-surface-canvas py-2 text-fg-tertiary hover:border-stroke-strong hover:bg-surface-panel hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :class="
        rail.collapsed.value
          ? 'pointer-events-auto translate-x-0 opacity-100'
          : 'pointer-events-none -translate-x-1.5 opacity-0'
      "
      :tabindex="rail.collapsed.value ? 0 : -1"
      :aria-hidden="!rail.collapsed.value"
      :aria-label="t('spaces.knowledge.related.title')"
      :title="`${t('spaces.inspector.reader.contextRelated')} (${rail.totalCount.value})`"
      @click="rail.collapsed.value = false"
    >
      <ChevronRight class="size-3 shrink-0" :stroke-width="1.8" />
      <span class="text-[9.5px] leading-none font-medium tabular-nums">{{ rail.totalCount.value }}</span>
    </button>
  </div>
</template>

<style scoped>
.rail-drawer {
  transition:
    width 240ms var(--knovum-panel-motion-easing),
    opacity 180ms var(--knovum-panel-motion-easing);
}

.rail-drawer-inner {
  transition: translate 240ms var(--knovum-panel-motion-easing);
}

.rail-seam-handle {
  transition:
    opacity 180ms var(--knovum-panel-motion-easing),
    translate 180ms var(--knovum-panel-motion-easing),
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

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
  .rail-drawer,
  .rail-drawer-inner,
  .rail-seam-handle,
  .rail-scroll-fade {
    transition: none;
  }
}
</style>
