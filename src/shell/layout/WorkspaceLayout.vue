<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";
import FeatureErrorBoundary from "../FeatureErrorBoundary.vue";
import { WORKSPACE_SIDEBAR_GEOMETRY } from "./sidebar-geometry";
import type { WorkspaceEdges } from "./use-workspace-edges";
import WorkspaceRightSidebar from "./WorkspaceRightSidebar.vue";
import WorkspaceSidebar from "./WorkspaceSidebar.vue";
import WorkspaceSidebarSash from "./WorkspaceSidebarSash.vue";

const props = defineProps<{
  workspace: WorkspaceDefinition;
  sidebarPinned: boolean;
  sidebarWidth: number;
  sidebarPreview: boolean;
  rightSidebarOpen: boolean;
  rightSidebarContentMounted: boolean;
  rightSidebarWidth: number;
  edges: WorkspaceEdges;
}>();
const emit = defineEmits<{
  "set-sidebar-width": [value: number];
  "set-right-sidebar-width": [value: number];
  "commit-layout": [];
  "open-sidebar-preview": [];
  "schedule-sidebar-close": [];
  "close-sidebar-preview": [];
}>();
const { t } = useI18n();
const sidebarVisible = computed(() => props.sidebarPinned || props.sidebarPreview);
const sidebarFloating = computed(() => props.sidebarPreview && !props.sidebarPinned);
/** Hover only governs the preview role; a pinned sidebar is already open and owns no hover state. */
function openPreview() {
  if (props.sidebarPinned) return;
  emit("open-sidebar-preview");
}
function schedulePreviewClose() {
  if (props.sidebarPinned) return;
  emit("schedule-sidebar-close");
}
</script>

<template>
  <div
    class="relative flex min-h-0 min-w-0 flex-1 overflow-hidden"
    :style="{
      '--workspace-sidebar-width': `${sidebarWidth}px`,
      '--workspace-right-sidebar-width': `${rightSidebarWidth}px`,
    }"
  >
    <!--
      Three full-bleed columns separated by 1px hairlines and isolated via CSS `contain: layout paint`
      so sidebar scrolling or AI token streaming never invalidates the center Konva canvas compositor.
      One sidebar surface serves pinned and hover-preview roles so its subtree never remounts.
    -->
    <div class="workspace-sidebar-slot" :style="{ '--workspace-leading-edge': `${edges.leading}px` }" />
    <div
      id="spaces-sidebar"
      class="workspace-sidebar-surface workspace-column-isolated"
      :class="{
        'is-floating': sidebarFloating,
        'rounded-r-xl': !sidebarPinned,
        'border-r border-(--knovum-window-border-color)': sidebarPinned,
      }"
      :style="{ transform: `translate3d(${edges.sidebar - sidebarWidth}px, 0, 0)` }"
      :aria-hidden="!sidebarVisible"
      :inert="!sidebarVisible"
      @pointerenter="openPreview"
      @pointerleave="schedulePreviewClose"
    >
      <div class="workspace-sidebar-elevation rounded-[inherit]" aria-hidden="true" />
      <div class="relative h-full min-h-0 overflow-hidden rounded-[inherit]">
        <WorkspaceSidebar :workspace="workspace" />
      </div>
    </div>

    <WorkspaceSidebarSash
      v-if="sidebarPinned"
      edge="leading"
      controls="spaces-sidebar"
      :label="t('shell.layout.resizeSidebar')"
      :width="sidebarWidth"
      :geometry="WORKSPACE_SIDEBAR_GEOMETRY"
      @resize="emit('set-sidebar-width', $event)"
      @commit="emit('commit-layout')"
    />

    <main class="workspace-column-isolated relative min-h-0 min-w-0 flex-1 overflow-hidden bg-surface-canvas select-text">
      <FeatureErrorBoundary reset-key="spaces">
        <component :is="workspace.view" />
      </FeatureErrorBoundary>
    </main>

    <WorkspaceSidebarSash
      v-if="rightSidebarOpen"
      edge="trailing"
      controls="spaces-right-sidebar"
      :label="t('shell.layout.resizeRightSidebar')"
      :width="rightSidebarWidth"
      :geometry="workspace.rightSidebarLayout"
      @resize="emit('set-right-sidebar-width', $event)"
      @commit="emit('commit-layout')"
    />
    <div
      id="spaces-right-sidebar"
      class="workspace-right-sidebar-slot workspace-column-isolated"
      :class="{ 'border-l border-(--knovum-window-border-color)': edges.trailing > 0 }"
      :style="{ width: `${edges.trailing}px` }"
      :inert="!rightSidebarOpen"
      :aria-hidden="!rightSidebarOpen"
    >
      <Transition name="workspace-pane-content">
        <WorkspaceRightSidebar v-if="rightSidebarContentMounted" :workspace="workspace" />
      </Transition>
    </div>

    <div
      v-if="!sidebarVisible"
      class="absolute top-0 bottom-14 left-0 z-40 w-1.5"
      @pointerenter="openPreview"
      @pointermove="openPreview"
      @pointerleave="schedulePreviewClose"
    />
    <Transition name="workspace-scrim">
      <button
        v-if="sidebarPreview"
        type="button"
        class="absolute inset-0 z-30 bg-surface-scrim"
        :aria-label="t('shell.layout.toggleSidebar')"
        @click="emit('close-sidebar-preview')"
      />
    </Transition>
  </div>
</template>

<style scoped src="./workspace-layout.css"></style>
