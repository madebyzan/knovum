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

function syncScrollEdges() {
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

function reconnectObserver() {
  resizeObserver?.disconnect();
  const scroller = scrollerRef.value;
  const content = contentRef.value;
  if (!scroller || !content) {
    syncScrollEdges();
    return;
  }
  resizeObserver = new ResizeObserver(syncScrollEdges);
  resizeObserver.observe(scroller);
  resizeObserver.observe(content);
  syncScrollEdges();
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
    void nextTick(syncScrollEdges);
  },
);

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});
</script>

<template>
  <aside
    v-if="rail.hasRelatedNodes.value"
    data-reader-context-rail
    class="pointer-events-none absolute top-0 left-0 z-20 flex max-h-full flex-col pt-2.5 pb-14 select-none"
  >
    <Transition name="rail-state" mode="out-in">
      <!-- Quiet in-place collapsed handle anchored to the reader seam -->
      <button
        v-if="rail.collapsed.value"
        key="collapsed"
        type="button"
        class="rail-handle group/handle pointer-events-auto ml-2.5 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg bg-surface-panel px-2 text-[11px] font-medium text-fg-secondary shadow-[0_1px_3px_rgba(15,23,42,0.06),0_3px_10px_-3px_rgba(15,23,42,0.08)] ring-1 ring-black/[0.06] hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus dark:ring-white/[0.1]"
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
            class="size-4 rounded-[4px] object-cover ring-[1.5px] ring-surface-panel"
            :class="index === 0 ? 'z-10' : ''"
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

      <!-- Floating 132px gallery rail with content-fitted atmospheric veil and scroll-edge alpha fade -->
      <div v-else key="expanded" class="relative flex min-h-0 flex-col">
        <div
          aria-hidden="true"
          class="rail-edge-veil pointer-events-none absolute -top-2.5 -bottom-4 left-0 w-[168px]"
        />

        <div
          class="pointer-events-auto relative z-10 ml-2.5 flex h-7 w-[132px] shrink-0 items-center justify-between"
        >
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

        <div
          ref="scroller"
          class="rail-scroller pointer-events-auto relative z-10 mt-0.5 min-h-0 w-[152px] [scrollbar-width:none] overflow-y-auto overscroll-contain px-2.5 pt-1 pb-3 [&::-webkit-scrollbar]:hidden"
          :class="{
            'has-top-fade': canScrollUp,
            'has-bottom-fade': canScrollDown,
          }"
          @scroll.passive="syncScrollEdges"
          @wheel.stop
        >
          <div ref="content" class="flex w-[132px] flex-col gap-2.5">
            <SpaceReaderRelatedPreview
              v-for="preview in rail.relatedNodes.value"
              :key="preview.id"
              :preview="preview"
              @open="rail.openRelatedNode(preview, $event)"
              @locate="rail.locateRelatedNode(preview.node.id)"
            />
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
    color-mix(in oklch, var(--color-surface-canvas) 94%, transparent) 66%,
    color-mix(in oklch, var(--color-surface-canvas) 58%, transparent) 84%,
    transparent 100%
  );
  -webkit-mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 28px), transparent 100%);
  mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 28px), transparent 100%);
}

.rail-scroller.has-top-fade {
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 18px, #000 100%);
  mask-image: linear-gradient(to bottom, transparent 0, #000 18px, #000 100%);
}

.rail-scroller.has-bottom-fade {
  -webkit-mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 44px), transparent 100%);
  mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 44px), transparent 100%);
}

.rail-scroller.has-top-fade.has-bottom-fade {
  -webkit-mask-image: linear-gradient(
    to bottom,
    transparent 0,
    #000 18px,
    #000 calc(100% - 44px),
    transparent 100%
  );
  mask-image: linear-gradient(
    to bottom,
    transparent 0,
    #000 18px,
    #000 calc(100% - 44px),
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
    opacity 180ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-state-leave-active {
  transform-origin: top left;
  transition:
    opacity 130ms cubic-bezier(0.4, 0, 1, 1),
    transform 150ms cubic-bezier(0.4, 0, 1, 1);
}

.rail-state-enter-from {
  opacity: 0;
  transform: translate3d(-8px, 0, 0) scale(0.99);
}

.rail-state-leave-to {
  opacity: 0;
  transform: translate3d(-6px, 0, 0) scale(0.99);
}

@media (prefers-reduced-motion: reduce) {
  .rail-handle,
  .rail-state-enter-active,
  .rail-state-leave-active {
    transition: none;
  }
}
</style>
