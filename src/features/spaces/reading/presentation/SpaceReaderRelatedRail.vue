<script setup lang="ts">
import { ChevronLeft } from "@lucide/vue";
import { nextTick, onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import SpaceReaderRelatedDeckHandle from "./SpaceReaderRelatedDeckHandle.vue";
import SpaceReaderRelatedPreview from "./SpaceReaderRelatedPreview.vue";
import { useReaderRelatedRail } from "./use-reader-related-rail";

const EDGE_FADE_THRESHOLD_PX = 4;
const MAX_STAGGER_INDEX = 7;
const DEAL_WINDOW_MS = 480;

const props = defineProps<{
  nodeId: string | undefined;
}>();

const { t } = useI18n();
const rail = useReaderRelatedRail(() => props.nodeId);
const scrollerRef = useTemplateRef<HTMLDivElement>("scroller");
const contentRef = useTemplateRef<HTMLDivElement>("content");

const canScrollUp = shallowRef(false);
const canScrollDown = shallowRef(false);
const isDealing = shallowRef(false);

let resizeObserver: ResizeObserver | undefined;
let edgeSyncFrame: number | undefined;
let dealTimer: ReturnType<typeof setTimeout> | undefined;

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

watch(
  () => rail.collapsed.value,
  (collapsed, wasCollapsed) => {
    if (dealTimer !== undefined) {
      clearTimeout(dealTimer);
      dealTimer = undefined;
    }
    if (wasCollapsed && !collapsed) {
      isDealing.value = true;
      dealTimer = setTimeout(() => {
        dealTimer = undefined;
        isDealing.value = false;
      }, DEAL_WINDOW_MS);
    } else {
      isDealing.value = false;
    }
  },
);

onBeforeUnmount(() => {
  if (dealTimer !== undefined) {
    clearTimeout(dealTimer);
    dealTimer = undefined;
  }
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
    <!-- Slim 132px editorial drawer gliding organically from the reader seam -->
    <aside
      class="rail-drawer h-full overflow-hidden bg-surface-canvas"
      :class="
        rail.collapsed.value
          ? 'w-0 border-r-0 opacity-0'
          : 'w-[132px] border-r border-stroke-divider opacity-100'
      "
      :aria-hidden="rail.collapsed.value"
      :inert="rail.collapsed.value"
    >
      <div class="flex h-full w-[132px] flex-col">
        <!-- Quiet understated top row: no count, no heavy bar; close chevron nudges left toward seam -->
        <div class="flex h-9 shrink-0 items-center justify-between px-2.5 pt-1">
          <span class="truncate text-[11px] font-medium tracking-[0.02em] text-fg-tertiary">
            {{ t("spaces.inspector.reader.contextRelated") }}
          </span>
          <UiTooltip :text="t('common.collapse')" side="right">
            <button
              type="button"
              class="group/tuck grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-fg-tertiary transition-colors duration-150 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus active:bg-surface-control-pressed"
              :aria-label="t('common.collapse')"
              @click="rail.collapsed.value = true"
            >
              <ChevronLeft
                class="size-3.5 transition-[translate] duration-220 ease-standard group-hover/tuck:-translate-x-0.5"
                :stroke-width="1.65"
              />
            </button>
          </UiTooltip>
        </div>

        <div class="relative flex min-h-0 flex-1 flex-col">
          <div
            aria-hidden="true"
            class="rail-scroll-fade rail-scroll-fade-top pointer-events-none absolute inset-x-0 top-0 z-10 h-5"
            :class="canScrollUp ? 'opacity-100' : 'opacity-0'"
          />
          <div
            ref="scroller"
            class="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-2 pt-0.5 pb-6 [&::-webkit-scrollbar]:hidden"
            @scroll.passive="scheduleScrollEdgeSync"
            @wheel.stop
          >
            <div ref="content" class="rail-list flex flex-col gap-2">
              <div
                v-for="(preview, index) in rail.relatedNodes.value"
                :key="preview.id"
                class="rail-item"
                :class="[
                  rail.collapsed.value ? 'rail-item-tucked' : 'rail-item-dealt',
                  isDealing && 'rail-item-dealing',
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
            class="rail-scroll-fade rail-scroll-fade-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 h-9"
            :class="canScrollDown ? 'opacity-100' : 'opacity-0'"
          />
        </div>
      </div>
    </aside>

    <!-- Mid-seam fanned playing-card deck handle when collapsed -->
    <SpaceReaderRelatedDeckHandle
      :previews="rail.relatedNodes.value"
      :visible="rail.collapsed.value"
      @open="rail.collapsed.value = false"
    />
  </div>
</template>

<style scoped>
.rail-drawer {
  transition:
    width 320ms cubic-bezier(0.32, 0.72, 0, 1),
    opacity 220ms cubic-bezier(0.32, 0.72, 0, 1);
}

/* Staggered card-deal glide on open + instant 0ms-delay spotlight focus at rest */
.rail-item {
  transition:
    opacity 260ms cubic-bezier(0.16, 1, 0.3, 1),
    translate 360ms cubic-bezier(0.16, 1, 0.3, 1),
    scale 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.rail-item-dealt {
  opacity: 1;
  translate: 0 0;
  scale: 1;
  transition-delay: 0ms;
}

.rail-item-dealt.rail-item-dealing {
  transition-delay: var(--rail-delay, 0ms);
}

.rail-item-tucked {
  opacity: 0;
  translate: -12px 0;
  scale: 0.96;
  transition-delay: 0ms;
}

/* Spotlight focus: hovering any card gently softens its neighbors so attention locks naturally */
.rail-list:hover .rail-item-dealt:not(:hover) {
  opacity: 0.64;
  transition-delay: 0ms;
}

.rail-list:hover .rail-item-dealt:hover {
  opacity: 1;
  transition-delay: 0ms;
}

.rail-scroll-fade {
  transition: opacity 200ms cubic-bezier(0.16, 1, 0.3, 1);
}

.rail-scroll-fade-top {
  background: linear-gradient(
    to bottom,
    var(--color-surface-canvas) 0%,
    color-mix(in oklch, var(--color-surface-canvas) 74%, transparent) 52%,
    transparent 100%
  );
}

.rail-scroll-fade-bottom {
  background: linear-gradient(
    to top,
    var(--color-surface-canvas) 0%,
    color-mix(in oklch, var(--color-surface-canvas) 84%, transparent) 46%,
    transparent 100%
  );
}

@media (prefers-reduced-motion: reduce) {
  .rail-drawer,
  .rail-item,
  .rail-scroll-fade {
    transition: none;
  }
}
</style>
