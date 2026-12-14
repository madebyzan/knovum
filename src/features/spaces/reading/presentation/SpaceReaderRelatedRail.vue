<script setup lang="ts">
import { PanelLeftClose, PanelLeftOpen } from "@lucide/vue";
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
    <!-- Smoothly sliding 136px editorial rail beside the canvas (fixed inner column prevents card reflow) -->
    <aside
      class="rail-drawer h-full overflow-hidden bg-surface-canvas"
      :class="
        rail.collapsed.value
          ? 'w-0 border-r-0 opacity-0'
          : 'w-[136px] border-r border-stroke-divider opacity-100'
      "
      :aria-hidden="rail.collapsed.value"
      :inert="rail.collapsed.value"
    >
      <div
        class="rail-drawer-inner flex h-full w-[136px] flex-col"
        :class="rail.collapsed.value ? '-translate-x-3' : 'translate-x-0'"
      >
        <!-- Quiet editorial header aligned with canvas top-4 rhythm, zero heavy chrome bar -->
        <div class="flex shrink-0 items-center justify-between px-2.5 pt-4 pb-2">
          <div class="flex min-w-0 items-center gap-1.5">
            <span class="truncate text-caption font-medium tracking-[-0.01em] text-fg-secondary">
              {{ t("spaces.inspector.reader.contextRelated") }}
            </span>
            <span
              class="inline-flex h-[17px] min-w-[17px] shrink-0 items-center justify-center rounded-full bg-surface-control px-1.5 text-[10px] font-medium text-fg-tertiary tabular-nums"
            >
              {{ rail.totalCount.value }}
            </span>
          </div>
          <button
            type="button"
            class="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus active:bg-surface-control-pressed"
            :aria-label="t('common.collapse')"
            :title="t('common.collapse')"
            @click="rail.collapsed.value = true"
          >
            <PanelLeftClose class="size-3.5" :stroke-width="1.6" />
          </button>
        </div>

        <div class="relative flex min-h-0 flex-1 flex-col">
          <div
            aria-hidden="true"
            class="rail-scroll-fade rail-scroll-fade-top pointer-events-none absolute inset-x-0 top-0 z-10 h-5"
            :class="canScrollUp ? 'opacity-100' : 'opacity-0'"
          />
          <div
            ref="scroller"
            class="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-2 pt-1 pb-5 [&::-webkit-scrollbar]:hidden"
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
            class="rail-scroll-fade rail-scroll-fade-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 h-8"
            :class="canScrollDown ? 'opacity-100' : 'opacity-0'"
          />
        </div>
      </div>
    </aside>

    <!-- Collapsed trigger matching Knovum's top-4 canvas toolbar language (exact height, concentric radius, zero heavy shadow) -->
    <div
      class="rail-collapsed-trigger absolute top-4 left-4 z-20 flex h-(--knovum-control-height-lg) items-center rounded-panel border border-stroke-strong bg-surface-overlay p-[3px]"
      :class="
        rail.collapsed.value
          ? 'pointer-events-auto translate-x-0 scale-100 opacity-100'
          : 'pointer-events-none -translate-x-2 scale-95 opacity-0'
      "
      :aria-hidden="!rail.collapsed.value"
    >
      <button
        type="button"
        class="inline-flex h-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-label font-medium text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus active:bg-surface-control-pressed"
        :tabindex="rail.collapsed.value ? 0 : -1"
        :aria-label="t('spaces.knowledge.related.title')"
        :title="t('spaces.knowledge.related.title')"
        @click="rail.collapsed.value = false"
      >
        <PanelLeftOpen class="size-3.5 shrink-0" :stroke-width="1.6" />
        <span class="whitespace-nowrap">{{ t("spaces.inspector.reader.contextRelated") }}</span>
        <span
          class="inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-surface-control px-1.5 text-[10px] font-medium text-fg-tertiary tabular-nums"
        >
          {{ rail.totalCount.value }}
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.rail-drawer {
  transition:
    width 260ms var(--knovum-panel-motion-easing),
    opacity 200ms var(--knovum-panel-motion-easing);
}

.rail-drawer-inner {
  transition: translate 260ms var(--knovum-panel-motion-easing);
}

.rail-collapsed-trigger {
  transform-origin: top left;
  transition:
    opacity 190ms var(--knovum-panel-motion-easing),
    translate 210ms var(--knovum-panel-motion-easing),
    scale 190ms var(--knovum-panel-motion-easing);
}

.rail-scroll-fade {
  transition: opacity 160ms var(--ease-standard);
}

.rail-scroll-fade-top {
  background: linear-gradient(
    to bottom,
    var(--color-surface-canvas) 0%,
    color-mix(in oklch, var(--color-surface-canvas) 72%, transparent) 55%,
    transparent 100%
  );
}

.rail-scroll-fade-bottom {
  background: linear-gradient(
    to top,
    var(--color-surface-canvas) 0%,
    color-mix(in oklch, var(--color-surface-canvas) 80%, transparent) 48%,
    transparent 100%
  );
}

@media (prefers-reduced-motion: reduce) {
  .rail-drawer,
  .rail-drawer-inner,
  .rail-collapsed-trigger,
  .rail-scroll-fade {
    transition: none;
  }
}
</style>
