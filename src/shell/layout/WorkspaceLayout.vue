<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, watch } from "vue";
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
  "sash-dragging-change": [dragging: boolean];
  "open-sidebar-preview": [];
  "enter-sidebar-surface": [];
  "leave-sidebar-surface": [];
  "cancel-sidebar-preview": [];
  "schedule-sidebar-close": [];
  "close-sidebar-preview": [];
  "open-settings": [pane?: string];
}>();
const { t } = useI18n();
const leadingSashDragging = shallowRef(false);
const trailingSashDragging = shallowRef(false);
const leadingOvershoot = shallowRef({ offsetPx: 0, progress: 0 });
const trailingOvershoot = shallowRef({ offsetPx: 0, progress: 0 });

const sidebarVisible = computed(() => props.sidebarPinned || props.sidebarPreview);
const sidebarFloating = computed(() => props.sidebarPreview && !props.sidebarPinned);
const leadingEdgeCurved = computed(() => props.sidebarPinned || props.edges.leading > 0);
const rightSidebarClosedAtRest = computed(
  () => !props.rightSidebarOpen && !props.rightSidebarExpanded && props.edges.trailing === 0,
);

const expectedLeading = computed(() => (props.sidebarPinned ? props.sidebarWidth : 0));
const expectedTrailing = computed(() => (props.rightSidebarOpen ? props.rightSidebarWidth : 0));
const leadingAnimating = computed(() => props.edges.leading !== expectedLeading.value);
const trailingAnimating = computed(() => props.edges.trailing !== expectedTrailing.value);

const effectiveLeading = computed(() =>
  Math.max(0, props.edges.leading - leadingOvershoot.value.offsetPx),
);
const effectiveTrailing = computed(() =>
  Math.max(0, props.edges.trailing - trailingOvershoot.value.offsetPx),
);

const stageStyle = computed(() => ({
  left: leadingAnimating.value ? "0px" : `${effectiveLeading.value}px`,
  right: trailingAnimating.value ? "0px" : `${effectiveTrailing.value}px`,
  transform: leadingAnimating.value ? `translate3d(${props.edges.leading}px, 0, 0)` : undefined,
}));

const leadingSidebarStyle = computed(() => ({
  transform: `translate3d(${props.edges.sidebar - props.sidebarWidth - leadingOvershoot.value.offsetPx}px, 0, 0)`,
  opacity:
    leadingOvershoot.value.progress > 0
      ? String(1 - leadingOvershoot.value.progress * 0.25)
      : undefined,
}));

const rightSidebarStyle = computed(() => {
  if (props.rightSidebarExpanded) return undefined;
  return {
    width: `${props.rightSidebarWidth}px`,
    transform: `translate3d(${props.rightSidebarWidth - props.edges.trailing + trailingOvershoot.value.offsetPx}px, 0, 0)`,
    opacity:
      trailingOvershoot.value.progress > 0
        ? String(1 - trailingOvershoot.value.progress * 0.25)
        : undefined,
  };
});

function handleLeadingSashDragging(active: boolean) {
  leadingSashDragging.value = active;
  if (!active) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
  emit("sash-dragging-change", leadingSashDragging.value || trailingSashDragging.value);
}

function handleTrailingSashDragging(active: boolean) {
  trailingSashDragging.value = active;
  if (!active) trailingOvershoot.value = { offsetPx: 0, progress: 0 };
  emit("sash-dragging-change", leadingSashDragging.value || trailingSashDragging.value);
}

watch(
  () => props.sidebarPinned,
  (pinned) => {
    if (!pinned) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
  },
);

watch(
  () => props.rightSidebarOpen,
  (open) => {
    if (!open) trailingOvershoot.value = { offsetPx: 0, progress: 0 };
  },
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
    class="relative h-full min-h-0 min-w-0 flex-1 overflow-hidden bg-surface-chrome"
    :style="{
      '--workspace-leading-edge': `${effectiveLeading}px`,
      '--workspace-trailing-edge': `${effectiveTrailing}px`,
      '--workspace-sidebar-width': `${sidebarWidth}px`,
      '--workspace-right-sidebar-width': `${rightSidebarWidth}px`,
    }"
  >
    <!--
      True full-height 3-column compositor shell (y=0..100%) resting on `bg-surface-chrome`:
      1. Left column (`#spaces-sidebar`): slides purely via GPU `translate3d`; when pinned, the
         adjacent stage curves inward with a 12px mirror radius and clipped-free 1px hairline arc;
         when floating in hover preview, `#spaces-sidebar` carries `rounded-r-xl` + airy elevation.
      2. Center column (`<main>`): keeps constant layout width during sidebar open/close animations
         (translating on leading motion, covered cleanly on trailing motion) for 120fps zero-reflow
         motion even on 100+ node canvases.
      3. Right column (`#spaces-right-sidebar`): fixed-width surface sliding via GPU `translate3d`,
         kept warm across closes and expandable to fullscreen while preserving a pinned left sidebar.
    -->
    <div
      class="workspace-sidebar-slot"
      :style="{ '--workspace-leading-edge': `${effectiveLeading}px` }"
    />
    <div
      id="spaces-sidebar"
      class="workspace-sidebar-surface workspace-column-isolated"
      :class="{
        'is-floating': sidebarFloating,
        'rounded-r-xl border-r border-stroke-default': !sidebarPinned,
      }"
      :style="leadingSidebarStyle"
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
      @dragging-change="handleLeadingSashDragging"
      @overshoot="leadingOvershoot = $event"
    />

    <main
      class="workspace-column-isolated workspace-stage-surface flex min-h-0 min-w-0 flex-col overflow-hidden bg-surface-canvas select-text"
      :class="[
        leadingEdgeCurved && 'workspace-stage-curved',
        leadingAnimating && 'is-motion',
        rightSidebarExpanded && 'invisible pointer-events-none',
      ]"
      :style="stageStyle"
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
      @dragging-change="handleTrailingSashDragging"
      @overshoot="trailingOvershoot = $event"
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
      :style="rightSidebarStyle"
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
      sits at z-38 above both `<main>` and `#spaces-right-sidebar.is-expanded` (z-35), and fades
      out cleanly when the floating `#spaces-sidebar` (z-40) slides in to prevent button ghosting.
    -->
    <div
      v-if="!sidebarPinned"
      class="workspace-header-controls workspace-unpinned-nav absolute top-0 left-0 z-38 flex h-(--knovum-titlebar-height) items-center gap-1 pr-2 pl-(--knovum-titlebar-navigation-padding-start)"
      :class="sidebarPreview && 'opacity-0 pointer-events-none'"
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

    <!-- Left-edge hover trigger starts below the 40px titlebar so it never interferes with traffic lights. -->
    <div
      v-if="!sidebarVisible"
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
