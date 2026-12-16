<script setup lang="ts">
import { computed, defineAsyncComponent, provide, shallowRef, toRef, watch } from "vue";
import { RouterView, useRoute } from "vue-router";

import { overlayScopeVisibleKey } from "../shared/contracts/overlay-scope-visibility";
import type { WorkspaceDefinition } from "../shared/contracts/workspace-definition";
import { workspaceLayoutMotionKey } from "../shared/contracts/workspace-layout-motion";
import FeatureErrorBoundary from "./FeatureErrorBoundary.vue";
import { useResponsiveSidebarGuard } from "./layout/use-responsive-sidebar-guard";
import type { WorkspaceEdges } from "./layout/use-workspace-edges";
import WorkspaceLayout from "./layout/WorkspaceLayout.vue";
import { useShellController } from "./use-shell-controller";

const CommandPalette = defineAsyncComponent(() => import("./commands/CommandPalette.vue"));
const KeyboardShortcutsModal = defineAsyncComponent(() => import("./commands/KeyboardShortcutsModal.vue"));

const props = defineProps<{ workspace: WorkspaceDefinition; workspaceActive: boolean }>();
const emit = defineEmits<{ openSettings: [pane?: string] }>();
const route = useRoute();
const workspaceActive = toRef(props, "workspaceActive");
const workspaceMounted = shallowRef(props.workspaceActive);
const layoutMotionActive = shallowRef(false);
watch(workspaceActive, (active) => {
  if (active) workspaceMounted.value = true;
});
const {
  commandOpen,
  shortcutsOpen,
  sidebarPinned,
  sidebarWidth,
  sidebarPreview,
  rightSidebarOpen,
  rightSidebarExpanded,
  rightSidebarContentMounted,
  rightSidebarWidth,
  commands,
  toggleSidebarFromControl,
  collapseSidebarFromSash,
  toggleRightSidebar,
  closeRightSidebar,
  exitRightSidebarExpanded,
  setSidebarWidth,
  setRightSidebarWidth,
  persistLayout,
  openSidebarPreview,
  enterSidebarSurface,
  leaveSidebarSurface,
  armSidebarPreview,
  scheduleSidebarPreviewClose,
  closeSidebarPreview,
} = useShellController(props.workspace, workspaceActive, (pane) => emit("openSettings", pane));
const { effectiveSidebarPinned, evaluateBudget, reclaimLeftSidebar } = useResponsiveSidebarGuard({
  sidebarPinned,
  sidebarWidth,
  rightSidebarOpen,
  rightSidebarWidth,
  closeSidebarPreview,
  closeRightSidebar,
});
function handleToggleSidebarFromControl() {
  if (reclaimLeftSidebar()) return;
  toggleSidebarFromControl();
}
function handleCommitLayout() {
  persistLayout();
  evaluateBudget();
}
// When the right column is expanded to fullscreen, pause the center canvas & reading surfaces.
provide(
  overlayScopeVisibleKey,
  computed(() => workspaceActive.value && !rightSidebarExpanded.value),
);
/**
 * Target geometry published once per state change (not 60fps via JS rAF):
 * WorkspaceLayout animates the actual slides exclusively on the GPU compositor via CSS transitions,
 * eliminating per-frame AppShell/WorkspaceLayout VNode diffs on heavy 100-1000+ node canvases.
 */
const edges = computed<WorkspaceEdges>(() => ({
  leading: effectiveSidebarPinned.value ? sidebarWidth.value : 0,
  sidebar: effectiveSidebarPinned.value || sidebarPreview.value ? sidebarWidth.value : 0,
  trailing: rightSidebarOpen.value ? rightSidebarWidth.value : 0,
}));
provide(
  workspaceLayoutMotionKey,
  computed(() => layoutMotionActive.value),
);
</script>

<template>
  <div
    v-if="!workspaceActive"
    class="absolute inset-0 z-10 h-full min-h-0 w-full min-w-0 overflow-hidden bg-surface-canvas"
  >
    <RouterView v-slot="{ Component }">
      <FeatureErrorBoundary :reset-key="route.fullPath">
        <component :is="Component" />
      </FeatureErrorBoundary>
    </RouterView>
  </div>
  <!-- Preserve workspace geometry while an application destination covers it. -->
  <div
    v-if="workspaceMounted"
    data-testid="workspace"
    class="workspace absolute inset-0 flex h-full min-h-0 w-full min-w-0 overflow-hidden bg-surface-chrome transition-colors duration-220 ease-standard select-none"
    :class="{ 'opacity-0': !workspaceActive }"
    :aria-hidden="!workspaceActive"
    :inert="!workspaceActive"
  >
    <WorkspaceLayout
      :workspace="workspace"
      :sidebar-pinned="effectiveSidebarPinned"
      :sidebar-width="sidebarWidth"
      :sidebar-preview="sidebarPreview"
      :right-sidebar-open="rightSidebarOpen"
      :right-sidebar-expanded="rightSidebarExpanded"
      :right-sidebar-content-mounted="rightSidebarContentMounted"
      :right-sidebar-width="rightSidebarWidth"
      :edges="edges"
      @toggle-sidebar="handleToggleSidebarFromControl"
      @collapse-sidebar="collapseSidebarFromSash"
      @toggle-right-sidebar="toggleRightSidebar"
      @collapse-right-sidebar="closeRightSidebar"
      @exit-right-sidebar-expanded="exitRightSidebarExpanded"
      @set-sidebar-width="setSidebarWidth"
      @set-right-sidebar-width="setRightSidebarWidth"
      @commit-layout="handleCommitLayout"
      @layout-motion-change="layoutMotionActive = $event"
      @open-sidebar-preview="openSidebarPreview"
      @enter-sidebar-surface="enterSidebarSurface"
      @leave-sidebar-surface="leaveSidebarSurface"
      @cancel-sidebar-preview="armSidebarPreview"
      @schedule-sidebar-close="scheduleSidebarPreviewClose"
      @close-sidebar-preview="closeSidebarPreview"
      @open-settings="(pane) => emit('openSettings', pane)"
    />
  </div>
  <CommandPalette v-if="commandOpen" v-model:open="commandOpen" :commands="commands" />
  <KeyboardShortcutsModal
    v-if="shortcutsOpen"
    v-model:open="shortcutsOpen"
    :commands="commands"
    @open-settings="(pane) => emit('openSettings', pane)"
  />
</template>
