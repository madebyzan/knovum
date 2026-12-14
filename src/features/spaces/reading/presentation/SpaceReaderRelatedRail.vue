<script setup lang="ts">
import { ChevronLeft } from "@lucide/vue";
import { onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import SpaceReaderRelatedDeckHandle from "./SpaceReaderRelatedDeckHandle.vue";
import SpaceReaderRelatedPreview from "./SpaceReaderRelatedPreview.vue";
import { useRailScrollEdges } from "./use-rail-scroll-edges";
import { useReaderRelatedRail } from "./use-reader-related-rail";

const MAX_STAGGER_INDEX = 7;
const REVEAL_STAGGER_WINDOW_MS = 480;

const props = defineProps<{
  nodeId: string | undefined;
}>();

const { t } = useI18n();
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
            :class="scrollEdges.canScrollUp.value ? 'opacity-100' : 'opacity-0'"
          />
          <div
            ref="scroller"
            class="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-2 pt-0.5 pb-6 [&::-webkit-scrollbar]:hidden"
            @scroll.passive="scrollEdges.scheduleSync"
            @wheel.stop
          >
            <div ref="content" class="flex flex-col gap-2">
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
            class="rail-scroll-fade rail-scroll-fade-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 h-9"
            :class="scrollEdges.canScrollDown.value ? 'opacity-100' : 'opacity-0'"
          />
        </div>
      </div>
    </aside>

    <!-- Mid-seam fanned deck handle when collapsed -->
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

/* Staggered preview reveal on open */
.rail-preview-slot {
  transition:
    opacity 260ms cubic-bezier(0.16, 1, 0.3, 1),
    translate 360ms cubic-bezier(0.16, 1, 0.3, 1),
    scale 320ms cubic-bezier(0.16, 1, 0.3, 1);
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
  .rail-preview-slot,
  .rail-scroll-fade {
    transition: none;
  }
}
</style>
