<script setup lang="ts">
import { useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";
import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiPanelToggleIcon from "../../shared/ui/UiPanelToggleIcon.vue";
import FeatureErrorBoundary from "../FeatureErrorBoundary.vue";
import TaskCenter from "../tasks/TaskCenter.vue";
import WorkspaceUpdateIndicator from "../updates/WorkspaceUpdateIndicator.vue";
import { WORKSPACE_SIDEBAR_GEOMETRY } from "./sidebar-geometry";
import type { WorkspaceEdges } from "./use-workspace-edges";
import { useWorkspaceLayoutMotion } from "./use-workspace-layout-motion";
import WorkspaceNavigationControls from "./WorkspaceNavigationControls.vue";
import WorkspaceRightSidebar from "./WorkspaceRightSidebar.vue";
import WorkspaceSidebar from "./WorkspaceSidebar.vue";
import WorkspaceSidebarSash from "./WorkspaceSidebarSash.vue";

const props = withDefaults(
  defineProps<{
    workspace: WorkspaceDefinition;
    sidebarPinned: boolean;
    sidebarWidth: number;
    sidebarPreview: boolean;
    rightSidebarOpen: boolean;
    rightSidebarExpanded?: boolean;
    rightSidebarContentMounted: boolean;
    rightSidebarWidth: number;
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
  "open-sidebar-preview": [];
  "enter-sidebar-surface": [];
  "leave-sidebar-surface": [];
  "cancel-sidebar-preview": [];
  "schedule-sidebar-close": [];
  "close-sidebar-preview": [];
  "open-settings": [pane?: string];
}>();
const { t } = useI18n();
const motion = useWorkspaceLayoutMotion(
  props,
  {
    root: useTemplateRef<HTMLElement>("root"),
    leadingSlot: useTemplateRef<HTMLElement>("leadingSlot"),
    trailingSlot: useTemplateRef<HTMLElement>("trailingSlot"),
    sidebarSurface: useTemplateRef<HTMLElement>("sidebarSurface"),
  },
  {
    onMotionChange: (animating) => emit("layout-motion-change", animating),
    onExitRightSidebarExpanded: () => emit("exit-right-sidebar-expanded"),
  },
);

function openPreviewFromEdge() {
  if (!props.sidebarPinned) emit("open-sidebar-preview");
}
function schedulePreviewClose() {
  if (!props.sidebarPinned) emit("cancel-sidebar-preview");
}
</script>

<template>
  <div
    ref="root"
    class="workspace-shell relative flex h-full min-h-0 min-w-0 flex-1 overflow-hidden bg-surface-chrome"
    :style="{
      '--workspace-leading-edge': `${motion.effectiveLeading.value}px`,
      '--workspace-trailing-edge': `${motion.effectiveTrailing.value}px`,
      '--workspace-sidebar-width': `${sidebarWidth}px`,
      '--workspace-right-sidebar-width': `${rightSidebarWidth}px`,
    }"
  >
    <div
      ref="leadingSlot"
      class="workspace-sidebar-slot relative h-full shrink-0"
      :class="{
        'is-sash-dragging': motion.leadingSashDragging.value,
      }"
      :style="{
        '--workspace-leading-edge': `${motion.effectiveLeading.value}px`,
        width: `${motion.effectiveLeading.value}px`,
      }"
    >
      <div
        id="spaces-sidebar"
        ref="sidebarSurface"
        class="workspace-sidebar-surface workspace-column-isolated"
        :class="{
          'is-floating': motion.sidebarFloating.value,
          'is-sash-dragging': motion.leadingSashDragging.value,
          'rounded-r-xl border-r border-stroke-default': !sidebarPinned,
        }"
        :style="motion.leadingSidebarStyle.value"
        :aria-hidden="!motion.sidebarVisible.value"
        :inert="!motion.sidebarVisible.value"
        @pointerenter="emit('enter-sidebar-surface')"
        @pointerleave="emit('leave-sidebar-surface')"
      >
        <div class="workspace-sidebar-elevation rounded-[inherit]" aria-hidden="true" />
        <div class="relative h-full min-h-0 overflow-hidden rounded-[inherit]">
          <WorkspaceSidebar :workspace="workspace" />
        </div>
      </div>
    </div>

    <WorkspaceSidebarSash
      v-if="sidebarPinned"
      edge="leading"
      controls="spaces-sidebar"
      :label="t('shell.layout.resizeSidebar')"
      :width="sidebarWidth"
      :default-width="WORKSPACE_SIDEBAR_GEOMETRY.defaultWidthPx"
      :geometry="WORKSPACE_SIDEBAR_GEOMETRY"
      @resize="emit('set-sidebar-width', $event)"
      @commit="emit('commit-layout')"
      @collapse="emit('collapse-sidebar')"
      @dragging-change="motion.handleLeadingSashDragging"
      @overshoot="motion.leadingOvershoot.value = $event"
    />

    <main
      class="workspace-column-isolated workspace-stage-surface relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface-canvas select-text"
      :class="[
        motion.leadingEdgeCurved.value && 'workspace-stage-curved',
        rightSidebarExpanded && 'invisible pointer-events-none',
      ]"
      :aria-hidden="rightSidebarExpanded"
      :inert="rightSidebarExpanded"
    >
      <header
        class="@container workspace-column-header relative flex h-(--knovum-titlebar-height) shrink-0 items-center border-b border-stroke-divider bg-surface-canvas [container-name:workspace-toolbar]"
      >
        <div data-tauri-drag-region class="absolute inset-0" />
        <div
          class="workspace-header-controls workspace-stage-tabs relative z-10 flex min-w-0 flex-1 items-center pr-2"
          :class="[
            sidebarPinned
              ? 'pl-2'
              : 'pl-[calc(var(--knovum-titlebar-navigation-padding-start)+6rem)]',
            motion.leadingSashDragging.value && 'is-sash-dragging',
          ]"
        >
          <component :is="workspace.toolbar" class="min-w-0 flex-1" />
        </div>
        <div
          class="workspace-header-controls relative z-20 flex h-full shrink-0 items-center bg-surface-canvas pr-2.5 pl-1"
        >
          <div class="flex items-center gap-1">
            <WorkspaceUpdateIndicator @open-settings="emit('open-settings', 'about')" />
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
              <UiPanelToggleIcon class="size-4" side="right" :open="rightSidebarOpen" />
            </UiIconButton>
          </div>
        </div>
      </header>
      <div class="workspace-stage-body relative min-h-0 flex-1 overflow-hidden">
        <FeatureErrorBoundary reset-key="spaces">
          <component :is="workspace.view" />
        </FeatureErrorBoundary>
      </div>
    </main>

    <WorkspaceSidebarSash
      v-if="rightSidebarOpen && !rightSidebarExpanded"
      edge="trailing"
      controls="spaces-right-sidebar"
      :label="t('shell.layout.resizeRightSidebar')"
      :width="rightSidebarWidth"
      :default-width="workspace.rightSidebarLayout.defaultWidthPx"
      :geometry="workspace.rightSidebarLayout"
      @resize="emit('set-right-sidebar-width', $event)"
      @commit="emit('commit-layout')"
      @collapse="emit('collapse-right-sidebar')"
      @dragging-change="motion.handleTrailingSashDragging"
      @overshoot="motion.trailingOvershoot.value = $event"
    />

    <div
      ref="trailingSlot"
      class="workspace-trailing-slot relative h-full shrink-0"
      :class="{
        'is-expanded': rightSidebarExpanded,
        'is-sash-dragging':
          motion.trailingSashDragging.value ||
          (rightSidebarExpanded && motion.leadingSashDragging.value),
        'is-closed': motion.rightSidebarClosedAtRest.value,
      }"
      :style="motion.trailingSlotStyle.value"
    >
      <div
        id="spaces-right-sidebar"
        class="workspace-right-sidebar-slot workspace-column-isolated"
        :class="{
          'is-expanded': rightSidebarExpanded,
          'workspace-stage-curved': rightSidebarExpanded && motion.leadingEdgeCurved.value,
          'is-closed': motion.rightSidebarClosedAtRest.value,
          'border-l border-stroke-default':
            !rightSidebarExpanded && !motion.rightSidebarClosedAtRest.value,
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
    </div>

    <div
      class="workspace-header-controls workspace-window-controls absolute top-0 left-0 z-45 flex h-(--knovum-titlebar-height) items-center justify-between pr-2 pl-(--knovum-titlebar-navigation-padding-start)"
      :class="motion.leadingSashDragging.value && 'is-sash-dragging'"
      :style="motion.windowControlsStyle.value"
    >
      <WorkspaceNavigationControls
        :sidebar-pinned="sidebarPinned"
        :preview-trigger="!sidebarPinned"
        @toggle-sidebar="emit('toggle-sidebar')"
        @preview-sidebar="emit('open-sidebar-preview')"
        @cancel-sidebar-preview="emit('cancel-sidebar-preview')"
      />
      <div class="shrink-0">
        <component :is="workspace.toolbarLeading" />
      </div>
    </div>

    <div
      v-if="!motion.sidebarVisible.value"
      class="absolute top-(--knovum-titlebar-height) bottom-0 left-0 z-40 w-2.5"
      @pointerenter="openPreviewFromEdge"
      @pointerleave="schedulePreviewClose"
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
