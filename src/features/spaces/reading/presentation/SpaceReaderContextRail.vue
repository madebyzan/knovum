<script setup lang="ts">
import { ChevronLeft, ChevronRight, LocateFixed, Sparkles } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import { useReaderContextRail } from "./use-reader-context-rail";

const INITIAL_VISIBLE_LIMIT = 5;

const props = defineProps<{
  nodeId: string | undefined;
}>();

const { t } = useI18n();
const rail = useReaderContextRail(() => props.nodeId);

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
    <button
      v-if="rail.collapsed.value"
      type="button"
      class="pointer-events-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-stroke-divider/80 bg-surface-panel/92 px-2.5 text-caption-sm font-medium text-fg-secondary shadow-sm backdrop-blur-md transition-all duration-150 hover:border-stroke-strong/70 hover:bg-surface-panel hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :aria-label="t('spaces.knowledge.related.title')"
      @click="rail.collapsed.value = false"
    >
      <Sparkles class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
      <span class="tabular-nums">{{ rail.totalCount.value }}</span>
      <ChevronRight class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
    </button>

    <div v-else class="flex min-h-0 w-[178px] flex-1 flex-col gap-2">
      <div
        class="pointer-events-auto flex items-center justify-between gap-1 rounded-full border border-stroke-divider/75 bg-surface-panel/90 p-0.5 shadow-xs backdrop-blur-md"
      >
        <div class="flex min-w-0 flex-1 items-center gap-0.5">
          <button
            v-if="rail.relatedItems.value.length"
            type="button"
            class="flex h-6 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full px-2 text-caption-sm font-medium transition-colors duration-120"
            :class="
              rail.activeTab.value === 'related'
                ? 'bg-surface-control text-fg-primary shadow-2xs'
                : 'text-fg-tertiary hover:text-fg-primary'
            "
            @click="rail.activeTab.value = 'related'"
          >
            <span class="truncate">{{ t("spaces.knowledge.related.title") }}</span>
            <span class="shrink-0 text-[10px] text-fg-tertiary tabular-nums">
              {{ rail.relatedItems.value.length }}
            </span>
          </button>
          <button
            v-if="rail.relationItems.value.length"
            type="button"
            class="flex h-6 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full px-2 text-caption-sm font-medium transition-colors duration-120"
            :class="
              rail.activeTab.value === 'relations'
                ? 'bg-surface-control text-fg-primary shadow-2xs'
                : 'text-fg-tertiary hover:text-fg-primary'
            "
            @click="rail.activeTab.value = 'relations'"
          >
            <span class="truncate">{{ t("spaces.knowledge.relations.title") }}</span>
            <span class="shrink-0 text-[10px] text-fg-tertiary tabular-nums">
              {{ rail.relationItems.value.length }}
            </span>
          </button>
        </div>
        <button
          type="button"
          class="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-fg-tertiary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :aria-label="t('common.collapse')"
          :title="t('common.collapse')"
          @click="rail.collapsed.value = true"
        >
          <ChevronLeft class="size-3.5" :stroke-width="1.6" />
        </button>
      </div>

      <div
        class="pointer-events-none flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div
          v-for="item in visibleItems"
          :key="item.id"
          class="group pointer-events-auto relative overflow-hidden rounded-xl border border-stroke-divider/75 bg-surface-panel/94 shadow-sm backdrop-blur-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-stroke-strong/70 hover:bg-surface-panel hover:shadow-md"
        >
          <button
            type="button"
            class="block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
            @click="rail.openItem(item, $event)"
          >
            <div
              v-if="item.thumbnail"
              class="aspect-[16/10] w-full overflow-hidden border-b border-stroke-divider/55 bg-surface-muted/50"
            >
              <img
                :src="item.thumbnail"
                alt=""
                class="size-full"
                :class="item.kind === 'image' ? 'object-contain p-1' : 'object-cover'"
                loading="lazy"
                decoding="async"
              />
            </div>
            <div class="space-y-0.5 px-2.5 py-2">
              <div class="flex items-center gap-1.5">
                <component
                  :is="nodeIcon(item.kind)"
                  v-if="!item.thumbnail"
                  class="size-3 shrink-0 text-fg-tertiary"
                  :stroke-width="1.6"
                />
                <span class="min-w-0 flex-1 truncate text-caption-sm font-medium text-fg-primary">
                  {{ item.title }}
                </span>
              </div>
              <div class="flex items-center gap-1 truncate text-[10.5px] text-fg-tertiary">
                <span class="truncate">{{ item.kindLabel }}</span>
                <template v-if="item.relationLabel">
                  <span aria-hidden="true" class="text-fg-tertiary/50">·</span>
                  <span class="truncate">{{ item.relationLabel }}</span>
                </template>
              </div>
            </div>
          </button>

          <button
            type="button"
            class="absolute top-1.5 right-1.5 grid size-6 cursor-pointer place-items-center rounded-md border border-stroke-divider/70 bg-surface-panel/90 text-fg-tertiary opacity-0 shadow-2xs backdrop-blur-sm transition-opacity duration-120 group-hover:opacity-100 hover:bg-surface-panel hover:text-fg-primary focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
            :aria-label="`${t('spaces.canvas.revealInCanvas')}: ${item.title}`"
            :title="t('spaces.canvas.revealInCanvas')"
            @click.stop="rail.locateItem(item.node.id)"
          >
            <LocateFixed class="size-3" :stroke-width="1.65" />
          </button>
        </div>

        <button
          v-if="hasMore"
          type="button"
          class="pointer-events-auto self-center rounded-full border border-stroke-divider/70 bg-surface-panel/88 px-2.5 py-1 text-caption-sm font-medium text-fg-tertiary backdrop-blur-sm transition-colors duration-120 hover:border-stroke-strong/70 hover:bg-surface-panel hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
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
  </aside>
</template>
