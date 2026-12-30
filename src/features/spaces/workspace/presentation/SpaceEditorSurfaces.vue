<script setup lang="ts">
import { defineAsyncComponent, inject, shallowRef, watch } from "vue";

import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import { useSpaceStore } from "../../session/space-store";
import type { SpaceEditorTab, SpacePublishTab } from "../../session/workbench-tab";
import { WORKSPACE_MEMORY_POLICY } from "../../session/workspace-memory-policy";
import SpaceEditorTabHost from "./SpaceEditorTabHost.vue";

const SpacePublishWorkbench = defineAsyncComponent(
  () => import("../../publishing/presentation/SpacePublishWorkbench.vue"),
);

const store = useSpaceStore();
const visible = inject(overlayScopeVisibleKey)!;
/** Ordered LRU list of mounted editor tab IDs (most-recently-used at the tail), capped by policy. */
const mountedTabOrder = shallowRef<readonly string[]>([]);

function workbenchVisible() {
  return visible.value && store.surface.kind !== "library" && store.surface.kind !== "publishing";
}

/** Open editors mount lazily on first activation and remain pooled up to the bounded LRU limit. */
function active(tab: SpaceEditorTab | SpacePublishTab) {
  return workbenchVisible() && store.activeTabId === tab.id;
}

function isMounted(tab: SpaceEditorTab | SpacePublishTab) {
  return active(tab) || mountedTabOrder.value.includes(tab.id);
}

watch(
  () => [visible.value, store.activeTabId, store.surface.kind, store.editorTabs, store.publishTabs] as const,
  ([, , , editorTabs, publishTabs]) => {
    const surfaceTabs = [...editorTabs, ...publishTabs];
    const validIds = new Set(surfaceTabs.map((tab) => tab.id));
    const next = mountedTabOrder.value.filter((id) => validIds.has(id));
    let activeTabId: string | undefined;
    for (const tab of surfaceTabs) {
      if (active(tab)) {
        activeTabId = tab.id;
        break;
      }
    }
    if (activeTabId) {
      const existingIndex = next.indexOf(activeTabId);
      if (existingIndex !== -1) next.splice(existingIndex, 1);
      next.push(activeTabId);
    }
    const maxTabs = WORKSPACE_MEMORY_POLICY.maxKeptAliveEditorTabs;
    while (next.length > maxTabs) {
      const evictIndex = next.findIndex((id) => id !== activeTabId);
      if (evictIndex === -1) break;
      next.splice(evictIndex, 1);
    }
    const unchanged =
      next.length === mountedTabOrder.value.length &&
      next.every((id, index) => id === mountedTabOrder.value[index]);
    if (!unchanged) mountedTabOrder.value = next;
  },
  { immediate: true },
);
</script>

<template>
  <template v-for="tab in store.editorTabs" :key="tab.id">
    <section
      v-if="isMounted(tab)"
      v-show="active(tab)"
      class="pointer-events-auto absolute inset-0 z-[35] bg-surface-canvas outline-none"
    >
      <SpaceEditorTabHost :tab="tab" :active="active(tab)" />
    </section>
  </template>

  <template v-for="tab in store.publishTabs" :key="tab.id">
    <section
      v-if="isMounted(tab)"
      v-show="active(tab)"
      class="pointer-events-auto absolute inset-0 z-[36] bg-surface-canvas outline-none"
    >
      <SpacePublishWorkbench :tab="tab" :active="active(tab)" />
    </section>
  </template>
</template>
