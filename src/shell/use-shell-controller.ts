import { useTimeoutFn } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { computed, provide, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { preferenceDefaults } from "../shared/contracts/generated/core/contract-values";
import type { WorkspaceDefinition } from "../shared/contracts/workspace-definition";
import { workspaceRightSidebarKey } from "../shared/contracts/workspace-right-sidebar";
import { workspaceSidebarKey } from "../shared/contracts/workspace-sidebar";
import { useShellCommands } from "./commands/use-shell-commands";
import { useWorkbenchLayoutPreferences } from "./layout/use-workbench-layout-preferences";

/**
 * Single-source hover-intent timings (no lockable armed-boolean state machine):
 * - Open delay (180ms) prevents hover preview from popping before a direct pin click.
 * - Close delay (220ms) gives natural slack when moving between edge/controls and sidebar.
 * - Collapse cooldown (320ms > 240ms CSS motion) prevents immediate re-trigger after collapsing.
 */
const PREVIEW_OPEN_DELAY_MS = 180;
const PREVIEW_CLOSE_DELAY_MS = 220;
const SIDEBAR_COLLAPSE_COOLDOWN_MS = 320;

export function useShellController(
  workspace: WorkspaceDefinition,
  workspaceActive: MaybeRefOrGetter<boolean>,
  openSettings: (pane?: string) => void,
) {
  const commandOpen = shallowRef(false);
  const shortcutsOpen = shallowRef(false);
  const {
    sidebarPinned,
    sidebarWidth,
    rightSidebarOpen: rightSidebarRequested,
    rightSidebarWidth,
    persist,
  } = useWorkbenchLayoutPreferences();
  const initialRightWidth =
    rightSidebarWidth.value === preferenceDefaults.workbench.rightSidebarWidth
      ? workspace.rightSidebarLayout.defaultWidthPx
      : rightSidebarWidth.value;
  rightSidebarWidth.value = clamp(
    Math.round(initialRightWidth),
    workspace.rightSidebarLayout.minWidthPx,
    workspace.rightSidebarLayout.maxWidthPx,
  );
  const rightSidebarOpen = computed(
    () => rightSidebarRequested.value && workspace.rightSidebarAvailable.value,
  );
  const rightSidebarExpanded = shallowRef(false);
  const sidebarPreview = shallowRef(false);
  const pointerInSidebar = shallowRef(false);
  const pointerInTrigger = shallowRef(false);
  let sidebarPreviewSuppressUntil = 0;

  /**
   * Keep the right sidebar subtree warm once opened (while the workspace supports it) so
   * closing slides the live surface out cleanly and reopening never stalls the slide animation
   * with a cold Vue/Pinia mount.
   */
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

  const { start: startSidebarPreviewOpen, stop: cancelSidebarPreviewOpen } = useTimeoutFn(
    () => {
      if (sidebarPinned.value || Date.now() < sidebarPreviewSuppressUntil) return;
      if (pointerInTrigger.value || pointerInSidebar.value) {
        sidebarPreview.value = true;
      }
    },
    PREVIEW_OPEN_DELAY_MS,
    { immediate: false },
  );
  const { start: startSidebarPreviewClose, stop: cancelSidebarPreviewClose } = useTimeoutFn(
    () => {
      if (!pointerInSidebar.value && !pointerInTrigger.value) {
        sidebarPreview.value = false;
      }
    },
    PREVIEW_CLOSE_DELAY_MS,
    { immediate: false },
  );

  function toggleSidebar() {
    setSidebarPinned(!sidebarPinned.value);
  }
  function collapseSidebarWithCooldown() {
    pointerInSidebar.value = false;
    pointerInTrigger.value = false;
    sidebarPreviewSuppressUntil = Date.now() + SIDEBAR_COLLAPSE_COOLDOWN_MS;
    cancelSidebarPreviewOpen();
    setSidebarPinned(false);
  }
  function toggleSidebarFromControl() {
    cancelSidebarPreviewOpen();
    if (sidebarPinned.value) {
      collapseSidebarWithCooldown();
      return;
    }
    setSidebarPinned(true);
  }
  function setSidebarPinned(value: boolean) {
    cancelSidebarPreviewOpen();
    cancelSidebarPreviewClose();
    sidebarPinned.value = value;
    sidebarPreview.value = false;
    if (value) sidebarPreviewSuppressUntil = 0;
    persist();
  }
  function setSidebarWidth(value: number) {
    sidebarWidth.value = Math.round(value);
  }
  function openSidebarPreview() {
    pointerInTrigger.value = true;
    if (sidebarPinned.value || Date.now() < sidebarPreviewSuppressUntil) return;
    cancelSidebarPreviewClose();
    if (sidebarPreview.value) return;
    startSidebarPreviewOpen();
  }
  function enterSidebarSurface() {
    pointerInSidebar.value = true;
    cancelSidebarPreviewOpen();
    if (!sidebarPinned.value && sidebarPreview.value) {
      cancelSidebarPreviewClose();
    }
  }
  function leaveSidebarSurface() {
    pointerInSidebar.value = false;
    cancelSidebarPreviewOpen();
    scheduleSidebarPreviewClose();
  }
  function leaveSidebarTrigger() {
    pointerInTrigger.value = false;
    cancelSidebarPreviewOpen();
    scheduleSidebarPreviewClose();
  }
  function scheduleSidebarPreviewClose() {
    cancelSidebarPreviewOpen();
    if (!sidebarPinned.value && !pointerInSidebar.value && !pointerInTrigger.value && sidebarPreview.value) {
      cancelSidebarPreviewClose();
      startSidebarPreviewClose();
    }
  }
  function closeSidebarPreview() {
    pointerInSidebar.value = false;
    pointerInTrigger.value = false;
    cancelSidebarPreviewOpen();
    cancelSidebarPreviewClose();
    sidebarPreview.value = false;
  }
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
  const setRightSidebarWidth = (value: number) => (rightSidebarWidth.value = Math.round(value));
  function closeRightSidebar() {
    rightSidebarExpanded.value = false;
    rightSidebarRequested.value = false;
    persist();
    document.getElementById("workspace-right-sidebar-toggle")?.focus();
  }
  function toggleRightSidebarExpanded() {
    if (!rightSidebarOpen.value) {
      openRightSidebar();
      rightSidebarExpanded.value = true;
      return;
    }
    rightSidebarExpanded.value = !rightSidebarExpanded.value;
  }
  function exitRightSidebarExpanded() {
    rightSidebarExpanded.value = false;
  }
  const rightSidebar = {
    open: openRightSidebar,
    close: closeRightSidebar,
    expanded: computed(() => rightSidebarExpanded.value),
    toggleExpand: toggleRightSidebarExpanded,
    exitExpand: exitRightSidebarExpanded,
  };
  const sidebar = {
    pinned: computed(() => sidebarPinned.value),
    reveal: () => setSidebarPinned(true),
    collapse: () => setSidebarPinned(false),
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
    sidebarWidth,
    sidebarPreview,
    rightSidebarOpen,
    rightSidebarExpanded,
    rightSidebarContentMounted,
    rightSidebarWidth,
    commands,
    toggleSidebarFromControl,
    collapseSidebarFromSash: collapseSidebarWithCooldown,
    setSidebarPinned,
    setSidebarWidth,
    setRightSidebarWidth,
    persistLayout: persist,
    openSidebarPreview,
    enterSidebarSurface,
    leaveSidebarSurface,
    armSidebarPreview: leaveSidebarTrigger,
    scheduleSidebarPreviewClose,
    closeSidebarPreview,
    toggleRightSidebar,
    closeRightSidebar,
    toggleRightSidebarExpanded,
    exitRightSidebarExpanded,
  };
}
