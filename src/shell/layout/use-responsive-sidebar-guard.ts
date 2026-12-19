import { useEventListener } from "@vueuse/core";
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

const MIN_MAIN_WORKSPACE_WIDTH = 480;

interface ResponsiveSidebarGuardOptions {
  sidebarPinned: MaybeRefOrGetter<boolean>;
  sidebarWidthPx: MaybeRefOrGetter<number>;
  rightSidebarOpen: MaybeRefOrGetter<boolean>;
  rightSidebarWidthPx: MaybeRefOrGetter<number>;
  closeSidebarPreview: () => void;
  closeRightSidebar: () => void;
}

/**
 * Keeps at least 480px for the primary workspace surface when both sidebars are open on narrow
 * desktop windows without mutating the persisted left-sidebar preference. Widening the window or
 * closing the right sidebar restores the left sidebar automatically; explicitly reopening the left
 * sidebar while narrow closes the right sidebar (last-opened wins).
 */
export function useResponsiveSidebarGuard(options: ResponsiveSidebarGuardOptions) {
  const sidebarAutoCollapsed = shallowRef(false);
  const effectiveSidebarPinned = computed(
    () => toValue(options.sidebarPinned) && !sidebarAutoCollapsed.value,
  );

  function isBelowMainWorkspaceBudget(): boolean {
    const viewportWidth = globalThis.innerWidth;
    if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return false;
    return (
      viewportWidth - toValue(options.sidebarWidthPx) - toValue(options.rightSidebarWidthPx) <
      MIN_MAIN_WORKSPACE_WIDTH
    );
  }

  function evaluateBudget() {
    if (!toValue(options.sidebarPinned) || !toValue(options.rightSidebarOpen)) {
      sidebarAutoCollapsed.value = false;
      return;
    }
    if (isBelowMainWorkspaceBudget()) {
      if (!sidebarAutoCollapsed.value) {
        sidebarAutoCollapsed.value = true;
        options.closeSidebarPreview();
      }
      return;
    }
    sidebarAutoCollapsed.value = false;
  }

  function reclaimLeftSidebar(): boolean {
    if (!sidebarAutoCollapsed.value) return false;
    sidebarAutoCollapsed.value = false;
    if (toValue(options.rightSidebarOpen) && isBelowMainWorkspaceBudget()) {
      options.closeRightSidebar();
    }
    return true;
  }

  useEventListener(globalThis, "resize", evaluateBudget);
  watch([() => toValue(options.sidebarPinned), () => toValue(options.rightSidebarOpen)], evaluateBudget, {
    immediate: true,
  });

  return {
    effectiveSidebarPinned,
    evaluateBudget,
    reclaimLeftSidebar,
  };
}
