<script setup lang="ts">
import { onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";

import SpaceReaderRelatedPreview from "./SpaceReaderRelatedPreview.vue";
import SpaceReaderRelatedSeamHandle from "./SpaceReaderRelatedSeamHandle.vue";
import { useRailScrollEdges } from "./use-rail-scroll-edges";
import { useReaderRelatedRail } from "./use-reader-related-rail";

const MAX_STAGGER_INDEX = 7;
const REVEAL_STAGGER_WINDOW_MS = 480;

const props = defineProps<{
  nodeId: string | undefined;
}>();

const rail = useReaderRelatedRail(() => props.nodeId);
const scrollerRef = useTemplateRef<HTMLDivElement>("scroller");
const contentRef = useTemplateRef<HTMLDivElement>("content");
const scrollEdges = useRailScrollEdges(scrollerRef, contentRef);

const staggeringReveal = shallowRef(false);
let revealStaggerTimer: ReturnType<typeof setTimeout> | undefined;

function clearRevealStaggerTimer() {
  if (revealStaggerTimer === undefined) return;
  clearTimeout(revealStaggerTimer);
  revealStaggerTimer = undefined;
}

function handleToggleCollapsed() {
  rail.collapsed.value = !rail.collapsed.value;
}

watch(
  () => props.nodeId,
  () => {
    scrollEdges.resetToTop();
  },
);

watch(
  () => rail.collapsed.value,
  (collapsed, wasCollapsed) => {
    clearRevealStaggerTimer();
    if (wasCollapsed && !collapsed) {
      staggeringReveal.value = true;
      revealStaggerTimer = setTimeout(() => {
        revealStaggerTimer = undefined;
        staggeringReveal.value = false;
      }, REVEAL_STAGGER_WINDOW_MS);
    } else {
      staggeringReveal.value = false;
    }
  },
);

onBeforeUnmount(clearRevealStaggerTimer);
</script>

<template>
  <div
    v-if="rail.hasRelatedNodes.value"
    data-reader-context-rail
    class="rail-shell relative flex h-full shrink-0 select-none"
  >
    <!-- Full-height 136px companion margin: zero header chrome, subtle tonal separation from canvas -->
    <aside
      class="rail-drawer h-full overflow-hidden"
      :class="
        rail.collapsed.value
          ? 'w-0 border-r-0 opacity-0'
          : 'w-[136px] border-r border-stroke-divider opacity-100'
      "
      :aria-hidden="rail.collapsed.value"
      :inert="rail.collapsed.value"
    >
      <div class="relative flex h-full w-[136px] flex-col">
        <div
          aria-hidden="true"
          class="rail-scroll-fade rail-scroll-fade-top pointer-events-none absolute inset-x-0 top-0 z-10 h-7"
          :class="scrollEdges.canScrollUp.value ? 'opacity-100' : 'opacity-0'"
        />
        <div
          ref="scroller"
          class="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-2.5 pt-2.5 pb-8 [&::-webkit-scrollbar]:hidden"
          @scroll.passive="scrollEdges.scheduleSync"
          @wheel.stop
        >
          <div ref="content" class="flex flex-col gap-2.5">
            <div
              v-for="(preview, index) in rail.relatedNodes.value"
              :key="preview.id"
              class="rail-preview-slot"
              :class="[
                rail.collapsed.value ? 'rail-preview-slot-collapsed' : 'rail-preview-slot-revealed',
                staggeringReveal && 'rail-preview-slot-staggering',
              ]"
              :style="{ '--rail-delay': `${Math.min(index, MAX_STAGGER_INDEX) * 26}ms` }"
            >
              <SpaceReaderRelatedPreview
                :preview="preview"
                @open="rail.openRelatedNode(preview, $event)"
                @locate="rail.locateRelatedNode(preview.node.id)"
              />
            </div>
          </div>
        </div>
        <div
          aria-hidden="true"
          class="rail-scroll-fade rail-scroll-fade-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 h-11"
          :class="scrollEdges.canScrollDown.value ? 'opacity-100' : 'opacity-0'"
        />
      </div>
    </aside>

    <SpaceReaderRelatedSeamHandle :collapsed="rail.collapsed.value" @toggle="handleToggleCollapsed" />
  </div>
</template>

<style scoped>
.rail-shell {
  --rail-surface: color-mix(in oklch, var(--color-surface-muted) 42%, var(--color-surface-canvas));
}

.rail-drawer {
  background-color: var(--rail-surface);
  transition:
    width 340ms cubic-bezier(0.32, 0.72, 0, 1),
    opacity 240ms cubic-bezier(0.32, 0.72, 0, 1);
}

/* Staggered preview wave on open */
.rail-preview-slot {
  transition:
    opacity 250ms cubic-bezier(0.22, 1, 0.36, 1),
    translate 350ms cubic-bezier(0.22, 1, 0.36, 1),
    scale 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-preview-slot-revealed {
  opacity: 1;
  translate: 0 0;
  scale: 1;
  transition-delay: 0ms;
}

.rail-preview-slot-revealed.rail-preview-slot-staggering {
  transition-delay: var(--rail-delay, 0ms);
}

.rail-preview-slot-collapsed {
  opacity: 0;
  translate: -12px 0;
  scale: 0.96;
  transition-delay: 0ms;
}

.rail-scroll-fade {
  transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-scroll-fade-top {
  background: linear-gradient(
    to bottom,
    var(--rail-surface) 0%,
    color-mix(in oklch, var(--rail-surface) 88%, transparent) 38%,
    color-mix(in oklch, var(--rail-surface) 44%, transparent) 72%,
    transparent 100%
  );
}

.rail-scroll-fade-bottom {
  background: linear-gradient(
    to top,
    var(--rail-surface) 0%,
    color-mix(in oklch, var(--rail-surface) 90%, transparent) 36%,
    color-mix(in oklch, var(--rail-surface) 48%, transparent) 72%,
    transparent 100%
  );
}

@media (prefers-reduced-motion: reduce) {
  .rail-drawer,
  .rail-preview-slot,
  .rail-scroll-fade {
    transition: none;
  }
}
</style>
