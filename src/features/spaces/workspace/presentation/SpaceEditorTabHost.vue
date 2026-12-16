<script setup lang="ts">
import { computed, defineAsyncComponent, type Component } from "vue";

import SpaceEditorLoading from "../../document-editing/presentation/SpaceEditorLoading.vue";
import { useDeferredEditorMount } from "../../document-editing/use-deferred-editor-mount";
import type { SpaceEditorTab } from "../../session/workbench-tab";

/**
 * Single registry for all non-canvas workbench editor tab surfaces (Markdown, Video, and future
 * editor kinds). Every editor tab shares the exact same Frame-0 instant-switch -> post-paint mount
 * lifecycle so clicking any new editor tab paints the tab switch immediately without main-thread lag.
 */
const EDITOR_SURFACE_BY_KIND: Readonly<Record<SpaceEditorTab["kind"], Component>> = {
  document: defineAsyncComponent(() => import("../../document-editing/presentation/SpaceTiptapEditor.vue")),
  video: defineAsyncComponent(() => import("../../video-editing/presentation/SpaceVideoEditor.vue")),
};

const props = defineProps<{ tab: SpaceEditorTab; active: boolean }>();
const mounted = useDeferredEditorMount(computed(() => props.tab.id));
const editorSurface = computed(() => EDITOR_SURFACE_BY_KIND[props.tab.kind]);
</script>

<template>
  <SpaceEditorLoading v-if="active && !mounted" />
  <component :is="editorSurface" v-if="mounted" :tab="tab" :active="active" />
</template>
