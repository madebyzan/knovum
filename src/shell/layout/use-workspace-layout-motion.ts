import { usePreferredReducedMotion } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, watch } from "vue";

import { PANEL_MOTION, type WorkspaceEdges } from "./use-workspace-edges";

interface WorkspaceLayoutMotionProps {
  sidebarPinned: boolean;
  sidebarWidth: number;
  sidebarPreview: boolean;
  rightSidebarOpen: boolean;
  rightSidebarExpanded: boolean;
  rightSidebarWidth: number;
  edges: WorkspaceEdges;
}

interface WorkspaceLayoutMotionCallbacks {
  onMotionChange(animating: boolean): void;
  onExitRightSidebarExpanded(): void;
}

const MOTION_SETTLE_MS = PANEL_MOTION.durationMs + 24;

function createPanelAnimationTimer(
  reducedMotion: () => boolean,
  onChange: () => void,
) {
  const active = shallowRef(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clear() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  }

  function trigger() {
    clear();
    if (reducedMotion()) {
      active.value = false;
      onChange();
      return;
    }
    active.value = true;
    onChange();
    timer = setTimeout(() => {
      timer = undefined;
      active.value = false;
      onChange();
    }, MOTION_SETTLE_MS);
  }

  return { active, clear, trigger };
}

/**
 * Owns panel transition settling, sash dragging/overshoot state, synchronized 3-column inline
 * geometry styles, and Escape-key exit for WorkspaceLayout.
 */
export function useWorkspaceLayoutMotion(
  props: WorkspaceLayoutMotionProps,
  callbacks: WorkspaceLayoutMotionCallbacks,
) {
  const reducedMotion = usePreferredReducedMotion();
  const leadingSashDragging = shallowRef(false);
  const trailingSashDragging = shallowRef(false);
  const leadingOvershoot = shallowRef({ offsetPx: 0, progress: 0 });
  const trailingOvershoot = shallowRef({ offsetPx: 0, progress: 0 });

  const emitMotionState = () => {
    callbacks.onMotionChange(
      leadingSashDragging.value ||
        trailingSashDragging.value ||
        leadingMotion.active.value ||
        trailingMotion.active.value,
    );
  };

  const isReduced = () => reducedMotion.value === "reduce";
  const leadingMotion = createPanelAnimationTimer(isReduced, emitMotionState);
  const trailingMotion = createPanelAnimationTimer(isReduced, emitMotionState);

  watch(
    () => props.sidebarPinned,
    (pinned, prev) => {
      if (!pinned) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
      if (prev !== undefined && pinned !== prev) leadingMotion.trigger();
    },
  );

  watch(
    () => props.rightSidebarOpen,
    (open, prev) => {
      if (!open) trailingOvershoot.value = { offsetPx: 0, progress: 0 };
      if (prev !== undefined && open !== prev) trailingMotion.trigger();
    },
  );

  const sidebarVisible = computed(() => props.sidebarPinned || props.sidebarPreview);
  const sidebarFloating = computed(() => props.sidebarPreview && !props.sidebarPinned);
  const leadingEdgeCurved = computed(
    () => props.sidebarPinned || leadingMotion.active.value || props.edges.leading > 0,
  );
  const rightSidebarClosedAtRest = computed(
    () =>
      !props.rightSidebarOpen &&
      !props.rightSidebarExpanded &&
      !trailingMotion.active.value &&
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

  function handleEscapeKey(event: KeyboardEvent) {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      event.isComposing ||
      !props.rightSidebarExpanded
    ) {
      return;
    }
    event.preventDefault();
    callbacks.onExitRightSidebarExpanded();
  }

  watch(
    () => props.rightSidebarExpanded,
    (expanded) => {
      if (expanded) globalThis.addEventListener("keydown", handleEscapeKey);
      else globalThis.removeEventListener("keydown", handleEscapeKey);
    },
    { immediate: true },
  );

  onScopeDispose(() => {
    leadingMotion.clear();
    trailingMotion.clear();
    globalThis.removeEventListener("keydown", handleEscapeKey);
  });

  return {
    leadingSashDragging,
    trailingSashDragging,
    leadingOvershoot,
    trailingOvershoot,
    trailingAnimating: trailingMotion.active,
    sidebarVisible,
    sidebarFloating,
    leadingEdgeCurved,
    rightSidebarClosedAtRest,
    anySashDragging,
    effectiveLeading,
    effectiveTrailing,
    stageStyle,
    windowControlsStyle,
    leadingSidebarStyle,
    rightSidebarStyle,
    handleLeadingSashDragging,
    handleTrailingSashDragging,
  };
}
