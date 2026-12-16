<script setup lang="ts">
import { computed, defineAsyncComponent, provide, shallowRef, toRef, watch } from "vue";
import { RouterView, useRoute } from "vue-router";

import { overlayScopeVisibleKey } from "../shared/contracts/overlay-scope-visibility";
import type { WorkspaceDefinition } from "../shared/contracts/workspace-definition";
import { workspaceRightTopbarSlotKey } from "../shared/contracts/workspace-right-topbar-slot";
import FeatureErrorBoundary from "./FeatureErrorBoundary.vue";
import { useResponsiveSidebarGuard } from "./layout/use-responsive-sidebar-guard";
import { useWorkspaceEdges } from "./layout/use-workspace-edges";
import WorkspaceLayout from "./layout/WorkspaceLayout.vue";
import WorkspaceToolbar from "./layout/WorkspaceToolbar.vue";
import { useShellController } from "./use-shell-controller";

const CommandPalette = defineAsyncComponent(() => import("./commands/CommandPalette.vue"));
const KeyboardShortcutsModal = defineAsyncComponent(() => import("./commands/KeyboardShortcutsModal.vue"));

const props = defineProps<{ workspace: WorkspaceDefinition; workspaceActive: boolean }>();
const emit = defineEmits<{ openSettings: [pane?: string] }>();
const route = useRoute();
const workspaceActive = toRef(props, "workspaceActive");
const workspaceMounted = shallowRef(props.workspaceActive);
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
  rightSidebarContentMounted,
  rightSidebarWidth,
  commands,
  toggleSidebarFromControl,
  toggleRightSidebar,
  closeRightSidebar,
  setSidebarWidth,
  setRightSidebarWidth,
  persistLayout,
  openSidebarPreview,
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
provide(overlayScopeVisibleKey, workspaceActive);
const rightTopbarSlot = shallowRef<HTMLElement | null>(null);
provide(workspaceRightTopbarSlotKey, rightTopbarSlot);
const edges = useWorkspaceEdges({
  sidebarPinned: effectiveSidebarPinned,
  sidebarVisible: computed(() => effectiveSidebarPinned.value || sidebarPreview.value),
  sidebarWidth,
  rightSidebarOpen,
  rightSidebarWidth,
});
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
    class="workspace absolute inset-0 flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-surface-canvas transition-colors duration-220 ease-standard select-none"
    :class="{ 'opacity-0': !workspaceActive }"
    :aria-hidden="!workspaceActive"
    :inert="!workspaceActive"
  >
    <WorkspaceToolbar
      :workspace="workspace"
      :sidebar-pinned="effectiveSidebarPinned"
      :right-sidebar-open="rightSidebarOpen"
      :edges="edges"
      @right-topbar-slot="rightTopbarSlot = $event"
      @toggle-right-sidebar="toggleRightSidebar"
      @toggle-sidebar="handleToggleSidebarFromControl"
      @preview-sidebar="openSidebarPreview"
      @cancel-sidebar-preview="armSidebarPreview"
      @open-settings="(pane) => emit('openSettings', pane)"
    />
    <WorkspaceLayout
      :workspace="workspace"
      :sidebar-pinned="effectiveSidebarPinned"
      :sidebar-width="sidebarWidth"
      :sidebar-preview="sidebarPreview"
      :right-sidebar-open="rightSidebarOpen"
      :right-sidebar-content-mounted="rightSidebarContentMounted"
      :right-sidebar-width="rightSidebarWidth"
      :edges="edges"
      @set-sidebar-width="setSidebarWidth"
      @set-right-sidebar-width="setRightSidebarWidth"
      @commit-layout="handleCommitLayout"
      @open-sidebar-preview="openSidebarPreview"
      @schedule-sidebar-close="scheduleSidebarPreviewClose"
      @close-sidebar-preview="closeSidebarPreview"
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
