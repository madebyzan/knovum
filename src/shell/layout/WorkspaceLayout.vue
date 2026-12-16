<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";
import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiPanelToggleIcon from "../../shared/ui/UiPanelToggleIcon.vue";
import FeatureErrorBoundary from "../FeatureErrorBoundary.vue";
import TaskCenter from "../tasks/TaskCenter.vue";
import WorkspaceUpdateIndicator from "../updates/WorkspaceUpdateIndicator.vue";
import { WORKSPACE_SIDEBAR_GEOMETRY } from "./sidebar-geometry";
import type { WorkspaceEdges } from "./use-workspace-edges";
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
  "open-sidebar-preview": [];
  "enter-sidebar-surface": [];
  "leave-sidebar-surface": [];
  "cancel-sidebar-preview": [];
  "schedule-sidebar-close": [];
  "close-sidebar-preview": [];
  "open-settings": [pane?: string];
}>();
const { t } = useI18n();
const sidebarVisible = computed(() => props.sidebarPinned || props.sidebarPreview);
const sidebarFloating = computed(() => props.sidebarPreview && !props.sidebarPinned);
const leadingEdgeCurved = computed(() => props.sidebarPinned || props.edges.leading > 0);
const rightSidebarClosedAtRest = computed(
  () => !props.rightSidebarOpen && !props.rightSidebarExpanded && props.edges.trailing === 0,
);
/** Hover only governs the preview role; a pinned sidebar is already open and owns no hover state. */
function openPreviewFromEdge() {
  if (props.sidebarPinned) return;
  emit("open-sidebar-preview");
}
function handleSidebarPointerEnter() {
  emit("enter-sidebar-surface");
}
function handleSidebarPointerLeave() {
  emit("leave-sidebar-surface");
}
function schedulePreviewClose() {
  if (props.sidebarPinned) return;
  emit("schedule-sidebar-close");
}

function handleEscapeKey(event: KeyboardEvent) {
  if (event.key !== "Escape" || !props.rightSidebarExpanded) return;
  event.preventDefault();
  emit("exit-right-sidebar-expanded");
}

watch(
  () => props.rightSidebarExpanded,
  (expanded) => {
    if (expanded) globalThis.addEventListener("keydown", handleEscapeKey);
    else globalThis.removeEventListener("keydown", handleEscapeKey);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  globalThis.removeEventListener("keydown", handleEscapeKey);
});
</script>

<template>
  <div
    class="relative flex h-full min-h-0 min-w-0 flex-1 overflow-hidden bg-surface-chrome"
    :style="{
      '--workspace-leading-edge': `${edges.leading}px`,
      '--workspace-sidebar-width': `${sidebarWidth}px`,
      '--workspace-right-sidebar-width': `${rightSidebarWidth}px`,
    }"
  >
    <!--
      True full-height 3-column shell (y=0..100%) resting on `bg-surface-chrome`:
      1. Left column (`#spaces-sidebar`): continuous navigation surface; when pinned, the adjacent
         stage curves inward with a matching 12px mirror radius + continuous 1px ring seam; when
         floating in hover preview, `#spaces-sidebar` carries `rounded-r-xl` without dimming the canvas.
      2. Center column (`<main>`): workspace tabs topbar + full-bleed canvas/editor stage.
      3. Right column (`#spaces-right-sidebar`): native conversation tabs topbar + panel body,
         kept warm across open/close slides and expandable across the stage (preserving left sidebar).
    -->
    <div
      class="workspace-sidebar-slot"
      :style="{ '--workspace-leading-edge': `${edges.leading}px` }"
    />
    <div
      id="spaces-sidebar"
      class="workspace-sidebar-surface workspace-column-isolated"
      :class="{
        'is-floating': sidebarFloating,
        'rounded-r-xl border-r border-stroke-default': !sidebarPinned,
      }"
      :style="{ transform: `translate3d(${edges.sidebar - sidebarWidth}px, 0, 0)` }"
      :aria-hidden="!sidebarVisible"
      :inert="!sidebarVisible"
      @pointerenter="handleSidebarPointerEnter"
      @pointerleave="handleSidebarPointerLeave"
    >
      <div class="workspace-sidebar-elevation rounded-[inherit]" aria-hidden="true" />
      <div class="relative h-full min-h-0 overflow-hidden rounded-[inherit]">
        <WorkspaceSidebar
          :workspace="workspace"
          :sidebar-pinned="sidebarPinned"
          @toggle-sidebar="emit('toggle-sidebar')"
        />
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
    />

    <main
      class="workspace-column-isolated workspace-stage-surface relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface-canvas select-text"
      :class="[
        leadingEdgeCurved && 'workspace-stage-curved',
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
          class="workspace-header-controls relative z-10 flex min-w-0 flex-1 items-center pr-2"
          :class="
            sidebarPinned
              ? 'pl-2'
              : 'pl-[calc(var(--knovum-titlebar-navigation-padding-start)+6.5rem)]'
          "
        >
          <component :is="workspace.toolbar" class="min-w-0 flex-1" />
        </div>
        <div class="workspace-header-controls relative z-10 flex shrink-0 items-center gap-1 pr-2.5 pl-1">
          <WorkspaceUpdateIndicator @open-settings="emit('open-settings', 'about')" />
          <TaskCenter :current-scope="workspace.currentScope?.value" />
          <UiIconButton
            v-if="workspace.rightSidebarAvailable.value && !rightSidebarOpen"
            id="workspace-right-sidebar-toggle"
            :label="t('shell.layout.toggleRightSidebar')"
            aria-controls="spaces-right-sidebar"
            :aria-expanded="rightSidebarOpen"
            shortcut="$mod+Shift+B"
            size="md"
            @click="emit('toggle-right-sidebar')"
          >
            <UiPanelToggleIcon class="size-4.5" side="right" :open="rightSidebarOpen" />
          </UiIconButton>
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
    />
    <div
      id="spaces-right-sidebar"
      class="workspace-right-sidebar-slot workspace-column-isolated"
      :class="{
        'is-expanded': rightSidebarExpanded,
        'workspace-stage-curved': rightSidebarExpanded && leadingEdgeCurved,
        'is-closed': rightSidebarClosedAtRest,
        'border-l border-stroke-default': !rightSidebarExpanded && edges.trailing > 0,
      }"
      :style="rightSidebarExpanded ? undefined : { width: `${edges.trailing}px` }"
      :inert="!rightSidebarOpen"
      :aria-hidden="!rightSidebarOpen"
    >
      <WorkspaceRightSidebar
        v-if="rightSidebarContentMounted"
        :workspace="workspace"
        :expanded="rightSidebarExpanded"
      />
    </div>

    <!--
      Single unpinned top-left navigation cluster (sidebar toggle + history back/forward):
      sits at z-38 above both `<main>` and `#spaces-right-sidebar.is-expanded` (z-35), and below
      the floating hover-preview `#spaces-sidebar` (z-40), so it never vanishes in fullscreen mode.
    -->
    <div
      v-if="!sidebarPinned"
      class="workspace-header-controls workspace-unpinned-nav absolute top-0 left-0 z-38 flex h-(--knovum-titlebar-height) items-center gap-1 pr-2 pl-(--knovum-titlebar-navigation-padding-start)"
    >
      <WorkspaceNavigationControls
        :sidebar-pinned="sidebarPinned"
        :preview-trigger="true"
        @toggle-sidebar="emit('toggle-sidebar')"
        @preview-sidebar="emit('open-sidebar-preview')"
        @cancel-sidebar-preview="emit('cancel-sidebar-preview')"
      />
      <component :is="workspace.toolbarLeading" class="shrink-0" />
    </div>

    <div
      v-if="!sidebarVisible"
      class="absolute inset-y-0 left-0 z-40 w-2"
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
