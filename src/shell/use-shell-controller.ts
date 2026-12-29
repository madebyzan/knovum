import { clamp } from "es-toolkit";
import { computed, nextTick, provide, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { preferenceDefaults } from "../shared/contracts/generated/core/contract-values";
import type { WorkspaceDefinition } from "../shared/contracts/workspace-definition";
import { workspaceRightSidebarKey } from "../shared/contracts/workspace-right-sidebar";
import { workspaceSidebarKey } from "../shared/contracts/workspace-sidebar";
import { useShellCommands } from "./commands/use-shell-commands";
import { useResponsiveSidebarGuard } from "./layout/use-responsive-sidebar-guard";
import { useSidebarPreview } from "./layout/use-sidebar-preview";
import { useWorkbenchLayoutPreferences } from "./layout/use-workbench-layout-preferences";

export function useShellController(
  workspace: WorkspaceDefinition,
  workspaceActive: MaybeRefOrGetter<boolean>,
  openSettings: (pane?: string) => void,
) {
  const commandOpen = shallowRef(false);
  const shortcutsOpen = shallowRef(false);
  const {
    sidebarPinned,
    sidebarWidthPx,
    rightSidebarOpen: rightSidebarRequested,
    rightSidebarWidthPx,
    persist,
  } = useWorkbenchLayoutPreferences();
  const initialRightWidth =
    rightSidebarWidthPx.value === preferenceDefaults.workbench.rightSidebarWidthPx
      ? workspace.rightSidebarLayout.defaultWidthPx
      : rightSidebarWidthPx.value;
  rightSidebarWidthPx.value = clamp(
    Math.round(initialRightWidth),
    workspace.rightSidebarLayout.minWidthPx,
    workspace.rightSidebarLayout.maxWidthPx,
  );
  const rightSidebarOpen = computed(
    () => rightSidebarRequested.value && workspace.rightSidebarAvailable.value,
  );
  const rightSidebarExpanded = shallowRef(false);
  const rightSidebarPanelSliding = shallowRef(false);
  const rightSidebarGeometryTransitioning = shallowRef(false);

  /** Keep the right sidebar subtree warm once opened so reopen never stalls slide motion. */
  const rightSidebarEverOpened = shallowRef(rightSidebarOpen.value);
  watch(
    [rightSidebarOpen, () => workspace.rightSidebarAvailable.value],
    ([open, available]) => {
      if (open) rightSidebarEverOpened.value = true;
      if (!open || !available) rightSidebarExpanded.value = false;
      if (!available) rightSidebarEverOpened.value = false;
    },
    { flush: "sync" },
  );
  watch(
    () => toValue(workspaceActive),
    (active) => {
      if (!active) rightSidebarExpanded.value = false;
    },
  );
  const rightSidebarContentMounted = computed(
    () => workspace.rightSidebarAvailable.value && (rightSidebarOpen.value || rightSidebarEverOpened.value),
  );

  const { effectiveSidebarPinned, evaluateBudget, reclaimLeftSidebar } = useResponsiveSidebarGuard({
    sidebarPinned,
    sidebarWidthPx,
    rightSidebarOpen,
    rightSidebarWidthPx,
    closeRightSidebar,
  });

  const {
    previewOpen: sidebarPreview,
    enterZone: enterSidebarPreviewZone,
    leaveZone: leaveSidebarPreviewZone,
    closePreview: closeSidebarPreview,
    resetForPin: resetSidebarPreviewForPin,
    beginCollapseCooldown: beginSidebarCollapseCooldown,
  } = useSidebarPreview({ pinned: effectiveSidebarPinned });

  function toggleSidebar() {
    if (reclaimLeftSidebar()) return;
    setSidebarPinned(!effectiveSidebarPinned.value);
  }
  function collapseSidebarWithCooldown() {
    beginSidebarCollapseCooldown();
    setSidebarPinned(false);
  }
  function toggleSidebarFromControl() {
    if (sidebarPinned.value) return collapseSidebarWithCooldown();
    setSidebarPinned(true);
  }
  function setSidebarPinned(value: boolean) {
    if (value) resetSidebarPreviewForPin();
    else closeSidebarPreview();
    sidebarPinned.value = value;
    persist();
  }
  const setSidebarWidth = (value: number) => (sidebarWidthPx.value = Math.round(value));
  function toggleRightSidebar() {
    if (!toValue(workspaceActive) || !workspace.rightSidebarAvailable.value) return;
    if (!rightSidebarOpen.value) workspace.openDefaultRightSidebar();
    rightSidebarRequested.value = !rightSidebarOpen.value;
    if (!rightSidebarRequested.value) rightSidebarExpanded.value = false;
    persist();
  }
  function openRightSidebar() {
    if (!toValue(workspaceActive) || !workspace.rightSidebarAvailable.value) return;
    rightSidebarRequested.value = true;
    persist();
  }
  const setRightSidebarWidth = (value: number) => (rightSidebarWidthPx.value = Math.round(value));
  function closeRightSidebar() {
    rightSidebarExpanded.value = false;
    rightSidebarRequested.value = false;
    persist();
    void nextTick(() => document.getElementById("workspace-right-sidebar-toggle")?.focus());
  }
  function toggleRightSidebarExpanded() {
    if (!toValue(workspaceActive) || !workspace.rightSidebarAvailable.value) return;
    if (!rightSidebarOpen.value) {
      workspace.openDefaultRightSidebar();
      openRightSidebar();
      rightSidebarExpanded.value = true;
      return;
    }
    rightSidebarExpanded.value = !rightSidebarExpanded.value;
  }
  const exitRightSidebarExpanded = () => (rightSidebarExpanded.value = false);
  function setRightSidebarMotion(state: { sliding: boolean; geometryTransitioning: boolean }) {
    rightSidebarPanelSliding.value = state.sliding;
    rightSidebarGeometryTransitioning.value = state.geometryTransitioning;
  }
  const rightSidebar = {
    open: openRightSidebar,
    close: closeRightSidebar,
    openState: computed(() => rightSidebarOpen.value),
    expanded: computed(() => rightSidebarExpanded.value),
    panelSliding: computed(() => rightSidebarPanelSliding.value),
    geometryTransitioning: computed(() => rightSidebarGeometryTransitioning.value),
    sidebarPreviewOpen: computed(() => sidebarPreview.value && !effectiveSidebarPinned.value),
    toggleExpand: toggleRightSidebarExpanded,
    exitExpand: exitRightSidebarExpanded,
  };
  const sidebar = {
    pinned: effectiveSidebarPinned,
    reveal: () => setSidebarPinned(true),
    collapse: () => setSidebarPinned(false),
    dismissPreview: closeSidebarPreview,
  };
  provide(workspaceRightSidebarKey, rightSidebar);
  provide(workspaceSidebarKey, sidebar);
  const workspaceCommands = workspace.useCommands({ sidebar, rightSidebar });
  const commands = useShellCommands({
    workspace,
    workspaceActive,
    workspaceCommands,
    openCommandPalette: () => (commandOpen.value = true),
    openSettings,
    openShortcuts: () => (shortcutsOpen.value = true),
    toggleSidebar,
    toggleRightSidebar,
  });
  return {
    commandOpen,
    shortcutsOpen,
    sidebarPinned,
    effectiveSidebarPinned,
    evaluateBudget,
    reclaimLeftSidebar,
    sidebarWidthPx,
    sidebarPreview,
    rightSidebarOpen,
    rightSidebarExpanded,
    rightSidebarContentMounted,
    rightSidebarWidthPx,
    commands,
    toggleSidebarFromControl,
    collapseSidebarFromSash: collapseSidebarWithCooldown,
    setSidebarPinned,
    setSidebarWidth,
    setRightSidebarWidth,
    setRightSidebarMotion,
    persistLayout: persist,
    enterSidebarPreviewZone,
    leaveSidebarPreviewZone,
    closeSidebarPreview,
    toggleRightSidebar,
    closeRightSidebar,
    toggleRightSidebarExpanded,
    exitRightSidebarExpanded,
  };
}
