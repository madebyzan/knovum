<script setup lang="ts">
import { useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";
import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiPublishIcon from "../../shared/ui/UiPublishIcon.vue";
import UiSidebarToggleIcon from "../../shared/ui/UiSidebarToggleIcon.vue";
import FeatureErrorBoundary from "../FeatureErrorBoundary.vue";
import TaskCenter from "../tasks/TaskCenter.vue";
import WorkspaceUpdateIndicator from "../updates/WorkspaceUpdateIndicator.vue";
import { WORKSPACE_SIDEBAR_GEOMETRY } from "./sidebar-geometry";
import type { SidebarPreviewZone } from "./use-sidebar-preview";
import { useWorkspaceLayoutMotion, type RightSidebarMotionState } from "./use-workspace-layout-motion";
import type { WorkspaceEdges } from "./workspace-edges";
import WorkspaceNavigationControls from "./WorkspaceNavigationControls.vue";
import WorkspaceOverlayScope from "./WorkspaceOverlayScope.vue";
import WorkspaceRightSidebar from "./WorkspaceRightSidebar.vue";
import WorkspaceSidebar from "./WorkspaceSidebar.vue";
import WorkspaceSidebarSash from "./WorkspaceSidebarSash.vue";

const props = withDefaults(
  defineProps<{
    workspace: WorkspaceDefinition;
    sidebarPinned: boolean;
    sidebarWidthPx: number;
    sidebarPreview: boolean;
    rightSidebarOpen: boolean;
    rightSidebarExpanded?: boolean;
    rightSidebarContentMounted: boolean;
    rightSidebarWidthPx: number;
    edges: WorkspaceEdges;
  }>(),
  { rightSidebarExpanded: false },
);
const emit = defineEmits<{
  "toggle-sidebar": [];
  "collapse-sidebar": [];
  "toggle-right-sidebar": [];
  "collapse-right-sidebar": [];
  "exit-right-sidebar-expanded": [];
  "set-sidebar-width": [value: number];
  "set-right-sidebar-width": [value: number];
  "commit-layout": [];
  "layout-motion-change": [animating: boolean];
  "right-sidebar-motion-change": [state: RightSidebarMotionState];
  "enter-sidebar-preview-zone": [zone: SidebarPreviewZone];
  "leave-sidebar-preview-zone": [zone: SidebarPreviewZone];
  "close-sidebar-preview": [];
  "open-settings": [pane?: string];
  "open-publishing": [];
}>();
const { t } = useI18n();
const motion = useWorkspaceLayoutMotion(
  props,
  {
    root: useTemplateRef<HTMLElement>("root"),
    sidebarSurface: useTemplateRef<HTMLElement>("sidebarSurface"),
    rightSidebar: useTemplateRef<HTMLElement>("rightSidebar"),
  },
  {
    onMotionChange: (animating) => emit("layout-motion-change", animating),
    onRightSidebarMotionChange: (state) => emit("right-sidebar-motion-change", state),
    onExitRightSidebarExpanded: () => emit("exit-right-sidebar-expanded"),
    onCloseSidebarPreview: () => emit("close-sidebar-preview"),
  },
);

function enterPreviewZone(zone: SidebarPreviewZone) {
  emit("enter-sidebar-preview-zone", zone);
}
function leavePreviewZone(zone: SidebarPreviewZone) {
  emit("leave-sidebar-preview-zone", zone);
}
</script>

<template>
  <div
    ref="root"
    class="workspace-shell relative isolate h-full min-h-0 min-w-0 flex-1 overflow-clip bg-surface-chrome"
    :style="{
      '--workspace-leading-edge': `${motion.effectiveLeading.value}px`,
      '--workspace-trailing-edge': `${motion.effectiveTrailing.value}px`,
      '--workspace-sidebar-width': `${sidebarWidthPx}px`,
      '--workspace-right-sidebar-width': `${rightSidebarWidthPx}px`,
    }"
  >
    <div
      class="workspace-sidebar-slot"
      :style="{ '--workspace-leading-edge': `${motion.effectiveLeading.value}px` }"
    />
    <div
      id="spaces-sidebar"
      ref="sidebarSurface"
      class="workspace-sidebar-surface workspace-column-isolated border-r border-stroke-default"
      :class="{
        'is-floating': motion.sidebarFloating.value,
        'is-sash-dragging': motion.leadingSashDragging.value,
        'rounded-r-xl': !sidebarPinned,
      }"
      :style="motion.leadingSidebarStyle.value"
      :aria-hidden="!motion.sidebarVisible.value"
      :inert="!motion.sidebarVisible.value"
      @pointerenter="enterPreviewZone('surface')"
      @pointerleave="leavePreviewZone('surface')"
    >
      <div class="workspace-sidebar-elevation rounded-[inherit]" aria-hidden="true" />
      <div class="relative h-full min-h-0 overflow-clip rounded-[inherit]">
        <WorkspaceSidebar :workspace="workspace" />
      </div>
    </div>

    <WorkspaceSidebarSash
      v-if="sidebarPinned"
      edge="leading"
      controls="spaces-sidebar"
      :label="t('shell.layout.resizeSidebar')"
      :width-px="sidebarWidthPx"
      :default-width-px="WORKSPACE_SIDEBAR_GEOMETRY.defaultWidthPx"
      :geometry="WORKSPACE_SIDEBAR_GEOMETRY"
      @resize="emit('set-sidebar-width', $event)"
      @commit="emit('commit-layout')"
      @collapse="emit('collapse-sidebar')"
      @dragging-change="motion.handleLeadingSashDragging"
      @overshoot="motion.leadingOvershoot.value = $event"
    />

    <main
      class="workspace-column-isolated workspace-stage-surface flex min-h-0 min-w-0 flex-col overflow-clip bg-surface-canvas select-text"
      :class="[
        motion.leadingEdgeCurved.value && 'workspace-stage-curved',
        rightSidebarExpanded && 'pointer-events-none invisible',
      ]"
      :aria-hidden="rightSidebarExpanded"
      :inert="rightSidebarExpanded"
    >
      <WorkspaceOverlayScope :active="!rightSidebarExpanded">
        <header
          class="workspace-column-header @container relative flex h-(--knovum-titlebar-height) shrink-0 items-center border-b border-stroke-divider bg-surface-canvas [container-name:workspace-toolbar]"
        >
          <div data-tauri-drag-region class="absolute inset-0" />
          <div
            class="workspace-header-controls workspace-stage-tabs relative z-10 flex min-w-0 flex-1 items-center"
            :style="motion.stageTabsStyle.value"
          >
            <component :is="workspace.toolbar" class="min-w-0 flex-1" />
          </div>
          <div
            class="workspace-header-controls workspace-header-trailing relative z-20 flex h-full shrink-0 items-center bg-surface-canvas pr-2.5 pl-1"
            :class="motion.trailingSashDragging.value && 'is-sash-dragging'"
            :style="motion.headerTrailingStyle.value"
          >
            <div class="flex items-center gap-1">
              <WorkspaceUpdateIndicator @open-settings="emit('open-settings', 'about')" />
              <UiIconButton
                data-testid="workspace-publishing-center"
                :label="t('spaces.publishing.center.title')"
                size="sm"
                tooltip
                @click="emit('open-publishing')"
              >
                <UiPublishIcon class="size-3.5" />
              </UiIconButton>
              <TaskCenter :current-scope="workspace.currentScope?.value" />
            </div>
            <div
              v-if="workspace.rightSidebarAvailable.value"
              class="workspace-right-toggle-slot"
              :class="[
                rightSidebarOpen && 'is-collapsed',
                motion.trailingSashDragging.value && 'is-sash-dragging',
              ]"
              :aria-hidden="rightSidebarOpen"
              :inert="rightSidebarOpen"
            >
              <UiIconButton
                :id="!rightSidebarOpen ? 'workspace-right-sidebar-toggle' : undefined"
                :label="t('shell.layout.toggleRightSidebar')"
                aria-controls="spaces-right-sidebar"
                :aria-expanded="rightSidebarOpen"
                shortcut="$mod+Shift+B"
                size="sm"
                @click="emit('toggle-right-sidebar')"
              >
                <UiSidebarToggleIcon class="size-4" side="right" :open="rightSidebarOpen" />
              </UiIconButton>
            </div>
          </div>
        </header>
        <div class="workspace-stage-body relative min-h-0 flex-1 overflow-clip">
          <FeatureErrorBoundary reset-key="spaces">
            <component :is="workspace.view" />
          </FeatureErrorBoundary>
        </div>
      </WorkspaceOverlayScope>
    </main>

    <WorkspaceSidebarSash
      v-if="rightSidebarOpen && !rightSidebarExpanded"
      edge="trailing"
      controls="spaces-right-sidebar"
      :label="t('shell.layout.resizeRightSidebar')"
      :width-px="rightSidebarWidthPx"
      :default-width-px="workspace.rightSidebarLayout.defaultWidthPx"
      :geometry="workspace.rightSidebarLayout"
      @resize="emit('set-right-sidebar-width', $event)"
      @commit="emit('commit-layout')"
      @collapse="emit('collapse-right-sidebar')"
      @dragging-change="motion.handleTrailingSashDragging"
      @overshoot="motion.trailingOvershoot.value = $event"
    />

    <div
      id="spaces-right-sidebar"
      ref="rightSidebar"
      class="workspace-right-sidebar-slot workspace-column-isolated"
      :class="{
        'is-expanded': rightSidebarExpanded,
        'is-sash-dragging':
          motion.trailingSashDragging.value || (rightSidebarExpanded && motion.leadingSashDragging.value),
        'workspace-stage-curved': rightSidebarExpanded && motion.leadingEdgeCurved.value,
        'is-closed': motion.rightSidebarClosedAtRest.value,
        'border-l border-stroke-default': !rightSidebarExpanded && !motion.rightSidebarClosedAtRest.value,
      }"
      :style="motion.rightSidebarStyle.value"
      :inert="!rightSidebarOpen"
      :aria-hidden="!rightSidebarOpen"
    >
      <WorkspaceRightSidebar
        v-if="rightSidebarContentMounted"
        :workspace="workspace"
        :expanded="rightSidebarExpanded"
      />
    </div>

    <div
      class="workspace-header-controls workspace-window-controls absolute top-0 left-0 z-45 flex h-(--knovum-titlebar-height) items-center justify-between pr-2 pl-(--knovum-titlebar-navigation-padding-start)"
      :style="motion.windowControlsStyle.value"
    >
      <WorkspaceNavigationControls
        :sidebar-pinned="sidebarPinned"
        :preview-trigger="!sidebarPinned"
        @toggle-sidebar="emit('toggle-sidebar')"
        @preview-sidebar="enterPreviewZone('toggle')"
        @cancel-sidebar-preview="leavePreviewZone('toggle')"
      />
      <div
        class="workspace-toolbar-leading shrink-0"
        :class="motion.leadingSashDragging.value && 'is-sash-dragging'"
        :style="motion.toolbarLeadingStyle.value"
        @pointerenter="enterPreviewZone('controls')"
        @pointerleave="leavePreviewZone('controls')"
      >
        <component :is="workspace.toolbarLeading" />
      </div>
    </div>

    <div
      v-if="!motion.sidebarVisible.value"
      class="absolute top-(--knovum-titlebar-height) bottom-0 left-0 z-40 w-2.5"
      @pointerenter="enterPreviewZone('edge')"
      @pointerleave="leavePreviewZone('edge')"
    />
    <button
      v-if="sidebarPreview"
      type="button"
      class="absolute inset-0 z-30 bg-transparent"
      :aria-label="t('shell.layout.toggleSidebar')"
      @click="emit('close-sidebar-preview')"
    />
  </div>
</template>

<style scoped src="./workspace-layout.css"></style>
