<script setup lang="ts">
import { ChevronLeft, ChevronRight, Sparkles } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SpaceReaderContextPreview from "./SpaceReaderContextPreview.vue";
import { useReaderContextRail } from "./use-reader-context-rail";

const INITIAL_VISIBLE_LIMIT = 5;

const props = defineProps<{
  nodeId: string | undefined;
}>();

const { t } = useI18n();
const rail = useReaderContextRail(() => props.nodeId);

const hasBothTabs = computed(
  () => rail.relatedItems.value.length > 0 && rail.relationItems.value.length > 0,
);
const visibleItems = computed(() =>
  rail.expanded.value ? rail.currentItems.value : rail.currentItems.value.slice(0, INITIAL_VISIBLE_LIMIT),
);
const hasMore = computed(() => rail.currentItems.value.length > INITIAL_VISIBLE_LIMIT);
</script>

<template>
  <aside
    v-if="rail.hasAny.value"
    data-reader-context-rail
    class="pointer-events-none absolute top-3 bottom-14 left-3 z-20 flex flex-col select-none"
  >
    <Transition name="rail-shell" mode="out-in">
      <button
        v-if="rail.collapsed.value"
        key="collapsed"
        type="button"
        class="pointer-events-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-stroke-divider/75 bg-surface-panel/92 px-2.5 text-caption-sm font-medium text-fg-secondary shadow-sm backdrop-blur-md transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:translate-x-0.5 hover:border-stroke-strong/70 hover:bg-surface-panel hover:text-fg-primary hover:shadow-md focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :aria-label="t('spaces.knowledge.related.title')"
        @click="rail.collapsed.value = false"
      >
        <Sparkles class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.65" />
        <span class="tabular-nums">{{ rail.totalCount.value }}</span>
        <ChevronRight class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.65" />
      </button>

      <div v-else key="expanded" class="flex min-h-0 w-[184px] flex-1 flex-col gap-2">
        <div
          class="pointer-events-auto flex items-center justify-between gap-1 rounded-full border border-stroke-divider/75 bg-surface-panel/90 p-0.5 shadow-xs backdrop-blur-md"
        >
          <div class="relative grid min-w-0 flex-1 items-center" :class="hasBothTabs ? 'grid-cols-2' : 'grid-cols-1'">
            <span
              v-if="hasBothTabs"
              aria-hidden="true"
              class="pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-full bg-surface-control shadow-2xs transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
              :class="rail.activeTab.value === 'relations' ? 'translate-x-full' : 'translate-x-0'"
            />
            <button
              v-if="rail.relatedItems.value.length"
              type="button"
              class="relative z-10 flex h-6 cursor-pointer items-center justify-center gap-1 rounded-full px-2 text-[11px] font-medium whitespace-nowrap transition-colors duration-150"
              :class="
                rail.activeTab.value === 'related'
                  ? 'text-fg-primary'
                  : 'text-fg-tertiary hover:text-fg-primary'
              "
              @click="rail.activeTab.value = 'related'"
            >
              <span>{{ t("spaces.inspector.reader.contextRelated") }}</span>
              <span class="text-[10px] text-fg-tertiary tabular-nums">
                {{ rail.relatedItems.value.length }}
              </span>
            </button>
            <button
              v-if="rail.relationItems.value.length"
              type="button"
              class="relative z-10 flex h-6 cursor-pointer items-center justify-center gap-1 rounded-full px-2 text-[11px] font-medium whitespace-nowrap transition-colors duration-150"
              :class="
                rail.activeTab.value === 'relations'
                  ? 'text-fg-primary'
                  : 'text-fg-tertiary hover:text-fg-primary'
              "
              @click="rail.activeTab.value = 'relations'"
            >
              <span>{{ t("spaces.inspector.reader.contextLinks") }}</span>
              <span class="text-[10px] text-fg-tertiary tabular-nums">
                {{ rail.relationItems.value.length }}
              </span>
            </button>
          </div>
          <button
            type="button"
            class="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
            :aria-label="t('common.collapse')"
            :title="t('common.collapse')"
            @click="rail.collapsed.value = true"
          >
            <ChevronLeft class="size-3.5" :stroke-width="1.65" />
          </button>
        </div>

        <div
          class="group/rail pointer-events-none flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pt-1 pb-6 [mask-image:linear-gradient(to_bottom,transparent_0%,black_8px,black_calc(100%-28px),transparent_100%)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <TransitionGroup name="rail-card" tag="div" class="flex flex-col gap-2.5">
            <SpaceReaderContextPreview
              v-for="(item, index) in visibleItems"
              :key="`${rail.activeTab.value}:${item.id}`"
              :item="item"
              :index="index"
              @open="rail.openItem(item, $event)"
              @locate="rail.locateItem(item.node.id)"
            />
          </TransitionGroup>

          <button
            v-if="hasMore"
            type="button"
            class="pointer-events-auto mt-3 shrink-0 self-center rounded-full border border-stroke-divider/70 bg-surface-panel/90 px-3 py-1 text-[11px] font-medium text-fg-tertiary shadow-2xs backdrop-blur-md transition-all duration-150 hover:border-stroke-strong/70 hover:bg-surface-panel hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
            @click="rail.expanded.value = !rail.expanded.value"
          >
            {{
              t(
                rail.expanded.value
                  ? "spaces.knowledge.related.showLess"
                  : "spaces.knowledge.related.show",
              )
            }}
          </button>
        </div>
      </div>
    </Transition>
  </aside>
</template>

<style scoped>
.rail-shell-enter-active,
.rail-shell-leave-active {
  transition:
    opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}
.rail-shell-enter-from,
.rail-shell-leave-to {
  opacity: 0;
  transform: translateX(-10px) scale(0.97);
}
.rail-card-enter-active {
  transition:
    opacity 240ms cubic-bezier(0.22, 1, 0.36, 1) var(--stagger-delay, 0ms),
    transform 280ms cubic-bezier(0.22, 1, 0.36, 1) var(--stagger-delay, 0ms);
}
.rail-card-leave-active {
  transition:
    opacity 140ms ease-out,
    transform 160ms ease-out;
}
.rail-card-enter-from {
  opacity: 0;
  transform: translateX(-12px) scale(0.96);
}
.rail-card-leave-to {
  opacity: 0;
  transform: translateX(-6px) scale(0.97);
}
</style>
