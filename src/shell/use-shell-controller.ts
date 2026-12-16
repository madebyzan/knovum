import { useTimeoutFn } from "@vueuse/core";
import { computed, provide, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { WorkspaceDefinition } from "../shared/contracts/workspace-definition";
import { workspaceRightSidebarKey } from "../shared/contracts/workspace-right-sidebar";
import { workspaceSidebarKey } from "../shared/contracts/workspace-sidebar";
import { useShellCommands } from "./commands/use-shell-commands";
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
    sidebarWidth,
    rightSidebarOpen: rightSidebarRequested,
    rightSidebarWidth,
    persist,
  } = useWorkbenchLayoutPreferences();
  const rightSidebarOpen = computed(
    () => rightSidebarRequested.value && workspace.rightSidebarAvailable.value,
  );
  const rightSidebarExpanded = shallowRef(false);
  const sidebarPreview = shallowRef(false);
  const sidebarPreviewArmed = shallowRef(true);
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
  const { start: startSidebarPreviewClose, stop: cancelSidebarPreviewClose } = useTimeoutFn(
    () => (sidebarPreview.value = false),
    160,
    { immediate: false },
  );
  function toggleSidebar() {
    setSidebarPinned(!sidebarPinned.value);
  }
  function toggleSidebarFromControl() {
    if (sidebarPinned.value) sidebarPreviewArmed.value = false;
    toggleSidebar();
  }
  function setSidebarPinned(value: boolean) {
    sidebarPinned.value = value;
    sidebarPreview.value = false;
    if (value) sidebarPreviewArmed.value = true;
    cancelSidebarPreviewClose();
    persist();
  }
  function setSidebarWidth(value: number) {
    sidebarWidth.value = Math.round(value);
  }
  function openSidebarPreview() {
    if (sidebarPinned.value || !sidebarPreviewArmed.value) return;
    cancelSidebarPreviewClose();
    sidebarPreview.value = true;
  }
  function armSidebarPreview() {
    sidebarPreviewArmed.value = true;
    scheduleSidebarPreviewClose();
  }
  function scheduleSidebarPreviewClose() {
    if (!sidebarPinned.value) {
      cancelSidebarPreviewClose();
      startSidebarPreviewClose();
    }
  }
  function closeSidebarPreview() {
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
    setSidebarPinned,
    setSidebarWidth,
    setRightSidebarWidth,
    persistLayout: persist,
    openSidebarPreview,
    armSidebarPreview,
    scheduleSidebarPreviewClose,
    closeSidebarPreview,
    toggleRightSidebar,
    closeRightSidebar,
    toggleRightSidebarExpanded,
    exitRightSidebarExpanded,
  };
}
