<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { scrollChildIntoHorizontalView } from "../../../../shared/dom/scrollable-target";
import { useHorizontalEdgeFade } from "../../../../shared/ui/use-horizontal-edge-fade";
import type { RightSidebarTabView } from "./right-sidebar-panel-registry";
import SpaceRightSidebarTab from "./SpaceRightSidebarTab.vue";

const props = defineProps<{
  tabs: readonly RightSidebarTabView[];
}>();

const emit = defineEmits<{
  activate: [tabId: string];
  close: [tabId: string];
  contextMenu: [view: RightSidebarTabView];
  beginRename: [];
}>();

const { t } = useI18n();
const tabsViewport = useTemplateRef<HTMLDivElement>("tabsViewport");
const { maskStyle: tabEdgeMaskStyle, sync: syncTabScrollEdges } = useHorizontalEdgeFade(tabsViewport);

function handleTabsWheel(event: WheelEvent) {
  const viewport = tabsViewport.value;
  if (!viewport || viewport.scrollWidth <= viewport.clientWidth) return;
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  event.preventDefault();
  viewport.scrollLeft += event.deltaY;
}

watch(
  () => [props.tabs.length, props.tabs.find((tab) => tab.active)?.id],
  async () => {
    await nextTick();
    scrollChildIntoHorizontalView(
      tabsViewport.value,
      tabsViewport.value?.querySelector<HTMLElement>('[data-active="true"]') ?? null,
    );
    syncTabScrollEdges();
  },
);
</script>

<template>
  <div
    ref="tabsViewport"
    role="tablist"
    :aria-label="t('spaces.space.tabs.label')"
    class="pointer-events-auto scrollbar-none flex min-w-0 items-center gap-1 overflow-x-auto py-1"
    :style="tabEdgeMaskStyle"
    @scroll.passive="syncTabScrollEdges"
    @wheel="handleTabsWheel"
  >
    <SpaceRightSidebarTab
      v-for="tab in tabs"
      :key="tab.id"
      :view="tab"
      @activate="emit('activate', tab.id)"
      @close="emit('close', tab.id)"
      @context-menu="emit('contextMenu', tab)"
      @begin-rename="emit('beginRename')"
    />
  </div>
</template>
