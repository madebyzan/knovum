<script setup lang="ts">
import { ChevronLeft } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import SpaceReaderContextPreview from "./SpaceReaderContextPreview.vue";
import { useReaderContextRail } from "./use-reader-context-rail";

const PEEK_LAYER_CLASSES = [
  "z-10 -rotate-7 -translate-x-0.5 translate-y-0 group-hover/deck:-rotate-12 group-hover/deck:-translate-x-1.5",
  "z-20 rotate-3 translate-x-1 translate-y-1.5 group-hover/deck:rotate-1 group-hover/deck:translate-x-1 group-hover/deck:translate-y-1",
  "z-30 -rotate-2 translate-x-0 translate-y-3 group-hover/deck:rotate-8 group-hover/deck:translate-x-2.5 group-hover/deck:translate-y-3.5",
] as const;

const props = defineProps<{
  nodeId: string | undefined;
}>();

const { t } = useI18n();
const rail = useReaderContextRail(() => props.nodeId);

const hasBothTabs = computed(
  () => rail.relatedItems.value.length > 0 && rail.relationItems.value.length > 0,
);
</script>

<template>
  <aside
    v-if="rail.hasAny.value"
    data-reader-context-rail
    class="pointer-events-none absolute top-3 bottom-14 left-2.5 z-20 flex flex-col select-none"
  >
    <Transition name="rail-shell" mode="out-in">
      <!-- Miniature fanned print deck when collapsed -->
      <button
        v-if="rail.collapsed.value"
        key="collapsed"
        type="button"
        class="group/deck pointer-events-auto relative mt-1 ml-1.5 h-12 w-12 cursor-pointer focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :aria-label="t('spaces.knowledge.related.title')"
        :title="t('spaces.knowledge.related.title')"
        @click="rail.collapsed.value = false"
      >
        <span
          v-for="(peek, idx) in rail.peekItems.value"
          :key="peek.id"
          class="peek-card absolute top-0 left-0 block h-8 w-9 overflow-hidden rounded-[8px] bg-surface-panel p-[2px] shadow-[0_3px_10px_-2px_rgba(15,23,42,0.18)] ring-1 ring-black/[0.08] dark:ring-white/[0.12]"
          :class="PEEK_LAYER_CLASSES[idx] ?? PEEK_LAYER_CLASSES[2]"
        >
          <img
            v-if="peek.thumbnail"
            :src="peek.thumbnail"
            alt=""
            class="size-full rounded-[6px] object-cover"
            loading="lazy"
            decoding="async"
          />
          <span
            v-else
            class="flex size-full flex-col justify-center gap-1 rounded-[6px] bg-surface-muted/60 px-1.5"
          >
            <component :is="nodeIcon(peek.kind)" class="size-2.5 text-fg-tertiary" :stroke-width="1.8" />
            <span class="h-0.5 w-4 rounded-full bg-fg-tertiary/35" />
          </span>
        </span>
        <span
          class="absolute -right-1 bottom-0.5 z-40 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-fg-primary px-1 text-[10px] font-semibold text-surface-panel tabular-nums shadow-xs ring-2 ring-surface-panel"
        >
          {{ rail.totalCount.value }}
        </span>
      </button>

      <!-- Slim vertical tactile print rail when expanded -->
      <div v-else key="expanded" class="flex min-h-0 flex-1 flex-col gap-1.5">
        <div
          class="pointer-events-auto ml-2.5 flex h-7 w-fit min-w-[148px] items-center justify-between gap-0.5 rounded-full bg-surface-panel p-0.5 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.12)] ring-1 ring-black/[0.07] dark:ring-white/[0.1]"
        >
          <div class="relative grid min-w-0 flex-1 items-center" :class="hasBothTabs ? 'grid-cols-2' : 'grid-cols-1'">
            <span
              v-if="hasBothTabs"
              aria-hidden="true"
              class="pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-full bg-surface-control transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
              :class="rail.activeTab.value === 'relations' ? 'translate-x-full' : 'translate-x-0'"
            />
            <button
              v-if="rail.relatedItems.value.length"
              type="button"
              class="relative z-10 flex h-6 cursor-pointer items-center justify-center gap-1 rounded-full px-2 text-[10.5px] font-medium whitespace-nowrap transition-colors duration-150"
              :class="
                rail.activeTab.value === 'related'
                  ? 'text-fg-primary'
                  : 'text-fg-tertiary hover:text-fg-primary'
              "
              @click="rail.activeTab.value = 'related'"
            >
              <span>{{ t("spaces.inspector.reader.contextRelated") }}</span>
              <span class="text-[9.5px] text-fg-tertiary tabular-nums">
                {{ rail.relatedItems.value.length }}
              </span>
            </button>
            <button
              v-if="rail.relationItems.value.length"
              type="button"
              class="relative z-10 flex h-6 cursor-pointer items-center justify-center gap-1 rounded-full px-2 text-[10.5px] font-medium whitespace-nowrap transition-colors duration-150"
              :class="
                rail.activeTab.value === 'relations'
                  ? 'text-fg-primary'
                  : 'text-fg-tertiary hover:text-fg-primary'
              "
              @click="rail.activeTab.value = 'relations'"
            >
              <span>{{ t("spaces.inspector.reader.contextLinks") }}</span>
              <span class="text-[9.5px] text-fg-tertiary tabular-nums">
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
          class="pointer-events-none flex min-h-0 w-[178px] flex-1 flex-col overflow-y-auto pt-2 pr-5 pb-8 pl-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <SpaceReaderContextPreview
            v-for="(item, index) in rail.currentItems.value"
            :key="`${rail.activeTab.value}:${item.id}`"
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
.rail-shell-enter-active,
.rail-shell-leave-active {
  transition:
    opacity 180ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-shell-enter-from,
.rail-shell-leave-to {
  opacity: 0;
  transform: translate3d(-8px, 0, 0) scale(0.96);
}

.peek-card {
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
</style>
