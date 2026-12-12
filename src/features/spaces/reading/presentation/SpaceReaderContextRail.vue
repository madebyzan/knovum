<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import SpaceReaderContextPreview from "./SpaceReaderContextPreview.vue";
import { useReaderContextRail } from "./use-reader-context-rail";

const props = defineProps<{
  nodeId: string | undefined;
}>();

const { t } = useI18n();
const rail = useReaderContextRail(() => props.nodeId);
</script>

<template>
  <aside
    v-if="rail.hasAny.value"
    data-reader-context-rail
    class="pointer-events-none absolute top-2.5 bottom-14 left-2 z-20 flex flex-col select-none"
  >
    <Transition name="rail-state" mode="out-in">
      <!-- Quiet in-place collapsed handle anchored to the exact same top-left coordinates -->
      <button
        v-if="rail.collapsed.value"
        key="collapsed"
        type="button"
        class="rail-handle group/handle pointer-events-auto ml-1.5 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg bg-surface-panel px-2 text-[11px] font-medium text-fg-secondary shadow-[0_1px_3px_rgba(15,23,42,0.06),0_3px_10px_-3px_rgba(15,23,42,0.08)] ring-1 ring-black/[0.06] hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus dark:ring-white/[0.1]"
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

      <!-- Slim, calm, straight 132px editorial gallery strip -->
      <div v-else key="expanded" class="flex min-h-0 flex-1 flex-col gap-1.5">
        <div class="pointer-events-auto flex h-7 w-[132px] items-center justify-between ml-2.5">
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
          class="pointer-events-none flex min-h-0 w-[152px] flex-1 flex-col gap-2.5 overflow-y-auto px-2.5 pt-1 pb-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <SpaceReaderContextPreview
            v-for="(item, index) in rail.items.value"
            :key="item.id"
            :item="item"
            :index="index"
            @open="rail.openItem(item, $event)"
            @locate="rail.locateItem(item.node.id)"
          />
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
