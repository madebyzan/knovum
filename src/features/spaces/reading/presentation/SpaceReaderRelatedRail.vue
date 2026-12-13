<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import SpaceReaderRelatedPreview from "./SpaceReaderRelatedPreview.vue";
import { useReaderRelatedRail } from "./use-reader-related-rail";

const props = defineProps<{
  nodeId: string | undefined;
}>();

const { t } = useI18n();
const rail = useReaderRelatedRail(() => props.nodeId);
const scrollerRef = useTemplateRef<HTMLDivElement>("scroller");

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

      <!-- Slim 140px frosted floating tray: content-fitted so empty space below stays clear for canvas -->
      <div
        v-else
        key="expanded"
        class="pointer-events-auto ml-2.5 flex min-h-0 w-[140px] flex-col overflow-hidden rounded-[14px] bg-surface-muted/88 shadow-[0_8px_24px_-8px_rgba(15,23,42,0.16),0_2px_6px_-2px_rgba(15,23,42,0.06)] ring-1 ring-black/[0.07] backdrop-blur-md dark:ring-white/[0.1]"
      >
        <div class="flex h-7 shrink-0 items-center justify-between border-b border-stroke-divider px-2">
          <div class="flex items-center gap-1 text-[10.5px] font-medium tracking-[-0.01em] text-fg-tertiary">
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
          class="min-h-0 [scrollbar-width:none] overflow-y-auto overscroll-contain p-1.5 [&::-webkit-scrollbar]:hidden"
          @wheel.stop
        >
          <div class="flex flex-col gap-2">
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
