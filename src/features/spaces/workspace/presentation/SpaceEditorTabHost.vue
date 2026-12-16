<script setup lang="ts">
import { computed, defineAsyncComponent, shallowRef, type Component } from "vue";

import { useDeferredEditorMount } from "../../document-editing/use-deferred-editor-mount";
import { useEditorTabLoading } from "../../session/editor-tab-loading";
import type { SpaceEditorTab } from "../../session/workbench-tab";

const loadedKinds = shallowRef<ReadonlySet<SpaceEditorTab["kind"]>>(new Set());

function markKindLoaded(kind: SpaceEditorTab["kind"]) {
  if (loadedKinds.value.has(kind)) return;
  const next = new Set(loadedKinds.value);
  next.add(kind);
  loadedKinds.value = next;
}

function registerAsyncEditorSurface(
  kind: SpaceEditorTab["kind"],
  loader: () => Promise<{ default: Component }>,
) {
  return defineAsyncComponent(() =>
    loader().then((module) => {
      markKindLoaded(kind);
      return module;
    }),
  );
}

/**
 * Single registry for all non-canvas workbench editor tab surfaces (Markdown, Video, and future
 * editor kinds). Every editor tab shares the exact same Frame-0 instant-switch -> post-paint mount
 * lifecycle and reports its loading state to the tab strip's unified progress indicator.
 */
const EDITOR_SURFACE_BY_KIND: Readonly<Record<SpaceEditorTab["kind"], Component>> = {
  document: registerAsyncEditorSurface(
    "document",
    () => import("../../document-editing/presentation/SpaceTiptapEditor.vue"),
  ),
  video: registerAsyncEditorSurface(
    "video",
    () => import("../../video-editing/presentation/SpaceVideoEditor.vue"),
  ),
};

const props = defineProps<{ tab: SpaceEditorTab; active: boolean }>();
const mounted = useDeferredEditorMount(computed(() => props.tab.id));
const editorSurface = computed(() => EDITOR_SURFACE_BY_KIND[props.tab.kind]);
const surfaceLoading = computed(() => !mounted.value || !loadedKinds.value.has(props.tab.kind));

useEditorTabLoading(
  () => props.tab.id,
  "mount",
  () => props.active && surfaceLoading.value,
);
</script>

<template>
  <component :is="editorSurface" v-if="mounted" :tab="tab" :active="active" />
</template>
