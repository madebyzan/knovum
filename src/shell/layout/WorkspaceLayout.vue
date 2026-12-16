<script setup lang="ts">
import { usePreferredReducedMotion } from "@vueuse/core";
import { computed, onBeforeUnmount, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";
import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiPanelToggleIcon from "../../shared/ui/UiPanelToggleIcon.vue";
import FeatureErrorBoundary from "../FeatureErrorBoundary.vue";
import TaskCenter from "../tasks/TaskCenter.vue";
import WorkspaceUpdateIndicator from "../updates/WorkspaceUpdateIndicator.vue";
import { WORKSPACE_SIDEBAR_GEOMETRY } from "./sidebar-geometry";
import { PANEL_MOTION, type WorkspaceEdges } from "./use-workspace-edges";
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
const reducedMotion = usePreferredReducedMotion();
const leadingSashDragging = shallowRef(false);
const trailingSashDragging = shallowRef(false);
const leadingOvershoot = shallowRef({ offsetPx: 0, progress: 0 });
const trailingOvershoot = shallowRef({ offsetPx: 0, progress: 0 });

/**
 * Unified, symmetrical CSS transition shell for BOTH leading and trailing sidebars:
 * - `<main>` transitions `left` and `right` continuously on the exact same `240ms cubic-bezier(0.2, 0, 0, 1)`
 *   curve as `#spaces-sidebar` and `#spaces-right-sidebar`, so every centered or edge-anchored child
 *   (floating canvas toolbar, bottom-right minimap, tab strip `+`/`v`, TaskCenter, `< >` nav) glides
 *   frame-by-frame with ZERO frame-0 or end-of-transition snaps/flashes.
 * - `layout-motion-change` gates expensive Konva/DOM culling (`useStageViewport`) and `SpaceView`
 *   reader width resync for the 240ms window while `useStageSurfaceSize` stays window-bound (0 Konva
 *   stage reallocations).
 */
const leadingAnimating = shallowRef(false);
const trailingAnimating = shallowRef(false);
let leadingSettleTimer: ReturnType<typeof setTimeout> | undefined;
let trailingSettleTimer: ReturnType<typeof setTimeout> | undefined;

const MOTION_SETTLE_MS = PANEL_MOTION.durationMs + 24;

function emitMotionState() {
  const active =
    leadingSashDragging.value ||
    trailingSashDragging.value ||
    leadingAnimating.value ||
    trailingAnimating.value;
  emit("layout-motion-change", active);
}

function clearLeadingTimer() {
  if (leadingSettleTimer !== undefined) {
    clearTimeout(leadingSettleTimer);
    leadingSettleTimer = undefined;
  }
}

function clearTrailingTimer() {
  if (trailingSettleTimer !== undefined) {
    clearTimeout(trailingSettleTimer);
    trailingSettleTimer = undefined;
  }
}

function markPanelAnimating(
  flag: typeof leadingAnimating,
  clearTimer: () => void,
  setTimer: (timer: ReturnType<typeof setTimeout> | undefined) => void,
) {
  clearTimer();
  if (reducedMotion.value === "reduce") {
    flag.value = false;
    emitMotionState();
    return;
  }
  flag.value = true;
  emitMotionState();
  setTimer(
    setTimeout(() => {
      setTimer(undefined);
      flag.value = false;
      emitMotionState();
    }, MOTION_SETTLE_MS),
  );
}

watch(
  () => props.sidebarPinned,
  (pinned, prev) => {
    if (!pinned) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
    if (prev === undefined || pinned === prev) return;
    markPanelAnimating(leadingAnimating, clearLeadingTimer, (timer) => {
      leadingSettleTimer = timer;
    });
  },
);

watch(
  () => props.rightSidebarOpen,
  (open, prev) => {
    if (!open) trailingOvershoot.value = { offsetPx: 0, progress: 0 };
    if (prev === undefined || open === prev) return;
    markPanelAnimating(trailingAnimating, clearTrailingTimer, (timer) => {
      trailingSettleTimer = timer;
    });
  },
);

const sidebarVisible = computed(() => props.sidebarPinned || props.sidebarPreview);
const sidebarFloating = computed(() => props.sidebarPreview && !props.sidebarPinned);
const leadingEdgeCurved = computed(
  () => props.sidebarPinned || leadingAnimating.value || props.edges.leading > 0,
);
const rightSidebarClosedAtRest = computed(
  () =>
    !props.rightSidebarOpen &&
    !props.rightSidebarExpanded &&
    !trailingAnimating.value &&
    props.edges.trailing === 0,
);
const anySashDragging = computed(() => leadingSashDragging.value || trailingSashDragging.value);

const effectiveLeading = computed(() =>
  Math.max(0, props.edges.leading - leadingOvershoot.value.offsetPx),
);
const effectiveTrailing = computed(() =>
  Math.max(0, props.edges.trailing - trailingOvershoot.value.offsetPx),
);

const stageStyle = computed(() => ({
  left: `${effectiveLeading.value}px`,
  right: `${effectiveTrailing.value}px`,
}));

const windowControlsStyle = computed(() => {
  if (!sidebarVisible.value) {
    return { width: "calc(var(--knovum-titlebar-navigation-padding-start) + 6rem)" };
  }
  const widthPx = props.sidebarPinned ? Math.max(effectiveLeading.value, 160) : props.sidebarWidth;
  return { width: `${widthPx}px` };
});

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
  emitMotionState();
}

function handleTrailingSashDragging(active: boolean) {
  trailingSashDragging.value = active;
  if (!active) trailingOvershoot.value = { offsetPx: 0, progress: 0 };
  emitMotionState();
}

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
  clearLeadingTimer();
  clearTrailingTimer();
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
      True full-height 3-column shell (y=0..100%) resting on `bg-surface-chrome`:
      - Window-pinned top-left controls (`.workspace-window-controls`, z-45) stay anchored next to
        macOS traffic lights so icons NEVER slide across or overlap traffic lights.
      - Left sidebar, center `<main>`, and right sidebar transition in exact 1:1 lockstep on the
        same 240ms cubic-bezier(0.2, 0, 0, 1) curve with zero end-of-animation snaps or flashes.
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
        'is-sash-dragging': leadingSashDragging,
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
        <WorkspaceSidebar :workspace="workspace" />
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
        anySashDragging && 'is-sash-dragging',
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
          class="workspace-header-controls workspace-stage-tabs relative z-10 flex min-w-0 flex-1 items-center pr-2"
          :class="[
            anySashDragging && 'is-sash-dragging',
            sidebarPinned
              ? 'pl-2'
              : 'pl-[calc(var(--knovum-titlebar-navigation-padding-start)+6rem)]',
          ]"
        >
          <component :is="workspace.toolbar" class="min-w-0 flex-1" />
        </div>
        <div
          class="workspace-header-controls relative z-10 flex shrink-0 items-center pr-2.5 pl-1"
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
              anySashDragging && 'is-sash-dragging',
            ]"
            :aria-hidden="rightSidebarOpen"
            :inert="rightSidebarOpen"
          >
            <UiIconButton
              v-if="!rightSidebarOpen || trailingAnimating"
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
      @dragging-change="handleTrailingSashDragging"
      @overshoot="trailingOvershoot = $event"
    />
    <div
      id="spaces-right-sidebar"
      class="workspace-right-sidebar-slot workspace-column-isolated"
      :class="{
        'is-expanded': rightSidebarExpanded,
        'is-sash-dragging': trailingSashDragging,
        'workspace-stage-curved': rightSidebarExpanded && leadingEdgeCurved,
        'is-closed': rightSidebarClosedAtRest,
        'border-l border-stroke-default': !rightSidebarExpanded && !rightSidebarClosedAtRest,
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
      Single window-pinned top-left navigation cluster (sidebar toggle + history back/forward):
      permanently anchored at z-45 next to macOS traffic lights across pinned, preview, unpinned,
      and fullscreen modes — zero icon sliding over traffic lights and smooth width transition.
    -->
    <div
      class="workspace-header-controls workspace-window-controls absolute top-0 left-0 z-45 flex h-(--knovum-titlebar-height) items-center justify-between pr-2 pl-(--knovum-titlebar-navigation-padding-start)"
      :class="leadingSashDragging && 'is-sash-dragging'"
      :style="windowControlsStyle"
    >
      <WorkspaceNavigationControls
        :sidebar-pinned="sidebarPinned"
        :preview-trigger="!sidebarPinned"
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
