<script setup lang="ts">
import { defineAsyncComponent, inject, shallowRef, watch } from "vue";

import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import SpaceDocumentTab from "../../document-editing/presentation/SpaceDocumentTab.vue";
import { useSpaceStore } from "../../session/space-store";
import type { SpaceEditorTab } from "../../session/workbench-tab";

const store = useSpaceStore();
const visible = inject(overlayScopeVisibleKey)!;
const SpaceVideoEditor = defineAsyncComponent(
  () => import("../../video-editing/presentation/SpaceVideoEditor.vue"),
);
const activatedTabIds = shallowRef<ReadonlySet<string>>(new Set());

/** Open editors mount lazily on first activation and then stay mounted across tab switches. */
function active(tab: SpaceEditorTab) {
  return visible.value && store.activeTabId === tab.id && store.surface.kind !== "library";
}

function isMounted(tab: SpaceEditorTab) {
  return active(tab) || activatedTabIds.value.has(tab.id);
}

watch(
  () => [visible.value, store.activeTabId, store.surface.kind, store.editorTabs] as const,
  ([, , , editorTabs]) => {
    const validIds = new Set(editorTabs.map((tab) => tab.id));
    let changed = false;
    const next = new Set<string>();
    for (const id of activatedTabIds.value) {
      if (validIds.has(id)) next.add(id);
      else changed = true;
    }
    for (const tab of editorTabs) {
      if (active(tab) && !next.has(tab.id)) {
        next.add(tab.id);
        changed = true;
      }
    }
    if (changed) activatedTabIds.value = next;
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
