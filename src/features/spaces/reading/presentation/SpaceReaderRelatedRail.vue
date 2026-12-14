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
  <aside
    v-if="rail.hasRelatedNodes.value"
    data-reader-context-rail
    class="pointer-events-none absolute top-0 bottom-0 left-0 z-20 flex flex-col select-none"
  >
    <Transition name="rail-state" mode="out-in">
      <!-- Quiet collapsed pill anchored to the reader seam -->
      <button
        v-if="rail.collapsed.value"
        key="collapsed"
        type="button"
        class="rail-handle group/handle pointer-events-auto mt-2.5 ml-2.5 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-stroke-default bg-surface-document px-2 text-[11px] font-medium text-fg-secondary shadow-control transition-colors duration-150 hover:border-stroke-strong hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :aria-label="t('spaces.knowledge.related.title')"
        :title="t('spaces.knowledge.related.title')"
        @click="rail.collapsed.value = false"
      >
        <span v-if="rail.peekThumbnails.value.length" class="flex items-center -space-x-1.5">
          <img
            v-for="(src, index) in rail.peekThumbnails.value"
            :key="src"
            :src="src"
            alt=""
            class="size-4 rounded-[4px] object-cover ring-[1.5px] ring-surface-document"
            :class="index === 0 ? 'z-10' : ''"
            loading="lazy"
            decoding="async"
          />
        </span>
        <span v-else class="text-fg-tertiary">{{ t("spaces.inspector.reader.contextRelated") }}</span>
        <span class="text-fg-tertiary tabular-nums">{{ rail.totalCount.value }}</span>
        <ChevronRight
          class="size-3 shrink-0 text-fg-tertiary transition-transform duration-180 ease-standard group-hover/handle:translate-x-0.5 group-hover/handle:text-fg-primary"
          :stroke-width="1.75"
        />
      </button>

      <!-- Architectural 164px margin rail: clean solid canvas backing + hairline edge, zero WKWebView layer traps -->
      <div
        v-else
        key="expanded"
        class="pointer-events-auto relative flex h-full min-h-0 w-[164px] flex-col border-r border-stroke-divider bg-surface-canvas pt-2.5 pb-12"
      >
        <div class="flex h-7 shrink-0 items-center justify-between px-3">
          <div class="flex items-baseline gap-1.5">
            <span class="text-[11px] font-medium tracking-[-0.01em] text-fg-secondary">
              {{ t("spaces.inspector.reader.contextRelated") }}
            </span>
            <span class="text-[10.5px] font-medium text-fg-tertiary tabular-nums">
              {{ rail.totalCount.value }}
            </span>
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

        <div class="relative mt-0.5 flex min-h-0 flex-1 flex-col">
          <div
            aria-hidden="true"
            class="rail-scroll-fade rail-scroll-fade-top pointer-events-none absolute inset-x-0 top-0 z-20 h-5"
            :class="canScrollUp ? 'opacity-100' : 'opacity-0'"
          />
          <div
            ref="scroller"
            class="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-3 pt-1 pb-6 [&::-webkit-scrollbar]:hidden"
            @scroll.passive="scheduleScrollEdgeSync"
            @wheel.stop
          >
            <div ref="content" class="flex flex-col gap-2.5">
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
            class="rail-scroll-fade rail-scroll-fade-bottom pointer-events-none absolute inset-x-0 bottom-0 z-20 h-10"
            :class="canScrollDown ? 'opacity-100' : 'opacity-0'"
          />
        </div>
      </div>
    </Transition>
  </aside>
</template>

<style scoped>
.rail-scroll-fade {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-scroll-fade-top {
  background: linear-gradient(
    to bottom,
    var(--color-surface-canvas) 0%,
    color-mix(in oklch, var(--color-surface-canvas) 75%, transparent) 55%,
    transparent 100%
  );
}

.rail-scroll-fade-bottom {
  background: linear-gradient(
    to top,
    var(--color-surface-canvas) 0%,
    color-mix(in oklch, var(--color-surface-canvas) 82%, transparent) 48%,
    transparent 100%
  );
}

.rail-state-enter-active {
  transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-state-leave-active {
  transition: opacity 110ms cubic-bezier(0.4, 0, 1, 1);
}

.rail-state-enter-from,
.rail-state-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .rail-scroll-fade,
  .rail-state-enter-active,
  .rail-state-leave-active {
    transition: none;
  }
}
</style>
