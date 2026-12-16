<script setup lang="ts">
import { defineAsyncComponent, inject, shallowRef, watch } from "vue";

import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import SpaceDocumentTab from "../../document-editing/presentation/SpaceDocumentTab.vue";
import { useSpaceStore } from "../../session/space-store";
import type { SpaceEditorTab } from "../../session/workbench-tab";
import { WORKSPACE_MEMORY_POLICY } from "../../session/workspace-memory-policy";

const store = useSpaceStore();
const visible = inject(overlayScopeVisibleKey)!;
const SpaceVideoEditor = defineAsyncComponent(
  () => import("../../video-editing/presentation/SpaceVideoEditor.vue"),
);
/** Ordered LRU list of mounted editor tab IDs (most-recently-used at the tail), capped by policy. */
const mountedTabOrder = shallowRef<readonly string[]>([]);

/** Open editors mount lazily on first activation and remain pooled up to the bounded LRU limit. */
function active(tab: SpaceEditorTab) {
  return visible.value && store.activeTabId === tab.id && store.surface.kind !== "library";
}

function isMounted(tab: SpaceEditorTab) {
  return active(tab) || mountedTabOrder.value.includes(tab.id);
}

watch(
  () => [visible.value, store.activeTabId, store.surface.kind, store.editorTabs] as const,
  ([, , , editorTabs]) => {
    const validIds = new Set(editorTabs.map((tab) => tab.id));
    const next = mountedTabOrder.value.filter((id) => validIds.has(id));
    let activeTabId: string | undefined;
    for (const tab of editorTabs) {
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
    <section v-if="isMounted(tab)" v-show="active(tab)" class="absolute inset-0 z-[35] outline-none">
      <SpaceDocumentTab v-if="tab.kind === 'document'" :tab="tab" :active="active(tab)" />
      <SpaceVideoEditor v-else :tab="tab" :active="active(tab)" />
    </section>
  </template>
</template>
