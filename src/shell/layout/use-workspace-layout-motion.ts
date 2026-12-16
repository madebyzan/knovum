import { usePreferredReducedMotion } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, watch, type Ref } from "vue";

import { PANEL_MOTION, type WorkspaceEdges } from "./use-workspace-edges";

interface WorkspaceLayoutMotionProps {
  sidebarPinned: boolean;
  sidebarWidth: number;
  sidebarPreview: boolean;
  rightSidebarOpen: boolean;
  rightSidebarExpanded: boolean;
  rightSidebarContentMounted: boolean;
  rightSidebarWidth: number;
  edges: WorkspaceEdges;
}

interface WorkspaceLayoutMotionElements {
  root: Ref<HTMLElement | null>;
  sidebarSurface: Ref<HTMLElement | null>;
  rightSidebar: Ref<HTMLElement | null>;
}

interface WorkspaceLayoutMotionCallbacks {
  onMotionChange(animating: boolean): void;
  onExitRightSidebarExpanded(): void;
}

const RIGHT_TOGGLE_SLOT_PX = 32; // 1.75rem width + 0.25rem margin-left
const TRANSITION_SAFETY_MS = PANEL_MOTION.durationMs + 80;
const COLLAPSED_CONTROLS_WIDTH_CSS = "calc(var(--knovum-titlebar-navigation-padding-start) + 6rem)";

/**
 * Pure GPU-compositor stationary-stage layout controller (Figma / Apple Freeform architecture).
 *
 * `<main>` stays permanently fixed at `inset: 0` (zero width/left/right mutations, zero
 * `will-change: transform` CALayer allocation/destruction, zero rounded clip-mask re-rasterization).
 * Only the permanently composited leading/trailing sidebars and lightweight trailing header cluster
 * animate via declarative CSS `transform: translate3d(...)` and `opacity` on the GPU compositor thread —
 * locking 60fps even on Intel Mac WKWebView with empty or 100+ node canvases.
 */
export function useWorkspaceLayoutMotion(
  props: WorkspaceLayoutMotionProps,
  elements: WorkspaceLayoutMotionElements,
  callbacks: WorkspaceLayoutMotionCallbacks,
) {
  const reducedMotion = usePreferredReducedMotion();
  const leadingSashDragging = shallowRef(false);
  const trailingSashDragging = shallowRef(false);
  const leadingOvershoot = shallowRef({ offsetPx: 0, progress: 0 });
  const trailingOvershoot = shallowRef({ offsetPx: 0, progress: 0 });
  const leadingAnimating = shallowRef(false);
  const trailingAnimating = shallowRef(false);

  const anySashDragging = computed(() => leadingSashDragging.value || trailingSashDragging.value);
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
  const effectiveLeading = computed(() =>
    Math.max(0, props.edges.leading - leadingOvershoot.value.offsetPx),
  );
  const effectiveTrailing = computed(() =>
    Math.max(0, props.edges.trailing - trailingOvershoot.value.offsetPx),
  );

  function emitMotionState() {
    callbacks.onMotionChange(
      leadingSashDragging.value ||
        trailingSashDragging.value ||
        leadingAnimating.value ||
        trailingAnimating.value,
    );
  }

  function createTransitionTracker(flag: Ref<boolean>) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cleanupListener: (() => void) | undefined;

    function stop() {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      cleanupListener?.();
      cleanupListener = undefined;
      if (flag.value) {
        flag.value = false;
        emitMotionState();
      }
    }

    function start(targetEl: HTMLElement | null) {
      stop();
      const root = elements.root.value;
      if (reducedMotion.value === "reduce" || anySashDragging.value || !root || root.clientWidth === 0) {
        return;
      }
      flag.value = true;
      emitMotionState();
      if (targetEl) {
        const onEnd = (event: TransitionEvent) => {
          if (event.target === targetEl && event.propertyName === "transform") stop();
        };
        targetEl.addEventListener("transitionend", onEnd);
        cleanupListener = () => targetEl.removeEventListener("transitionend", onEnd);
      }
      timer = setTimeout(stop, TRANSITION_SAFETY_MS);
    }

    return { start, stop };
  }

  const leadingTracker = createTransitionTracker(leadingAnimating);
  const trailingTracker = createTransitionTracker(trailingAnimating);

  watch(
    () => props.sidebarPinned,
    (pinned, prevPinned) => {
      if (!pinned && prevPinned) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
      leadingTracker.start(elements.sidebarSurface.value);
    },
  );

  watch(
    () => props.rightSidebarOpen,
    (open, prevOpen) => {
      if (!open && prevOpen) trailingOvershoot.value = { offsetPx: 0, progress: 0 };
      if (props.rightSidebarExpanded) return;
      trailingTracker.start(elements.rightSidebar.value);
    },
  );

  const windowControlsStyle = computed(() => {
    if (!sidebarVisible.value) return { width: COLLAPSED_CONTROLS_WIDTH_CSS };
    const widthPx = props.sidebarPinned
      ? Math.max(effectiveLeading.value, 160)
      : props.sidebarWidth;
    return { width: `${widthPx}px` };
  });

  const stageTabsStyle = computed(() => ({
    paddingLeft: props.sidebarPinned
      ? `${effectiveLeading.value + 8}px`
      : COLLAPSED_CONTROLS_WIDTH_CSS,
    paddingRight: `${Math.max(8, effectiveTrailing.value)}px`,
  }));

  const headerTrailingStyle = computed(() => {
    const shift = effectiveTrailing.value > 0 ? Math.max(0, effectiveTrailing.value - RIGHT_TOGGLE_SLOT_PX) : 0;
    return {
      transform: `translate3d(${-shift}px, 0, 0)`,
    };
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
      transform: `translate3d(${props.rightSidebarWidth - effectiveTrailing.value}px, 0, 0)`,
      opacity:
        trailingOvershoot.value.progress > 0
          ? String(1 - trailingOvershoot.value.progress * 0.25)
          : undefined,
    };
  });

  function handleLeadingSashDragging(active: boolean) {
    if (active) leadingTracker.stop();
    leadingSashDragging.value = active;
    if (!active) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
    emitMotionState();
  }

  function handleTrailingSashDragging(active: boolean) {
    if (active) trailingTracker.stop();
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
    leadingTracker.stop();
    trailingTracker.stop();
    globalThis.removeEventListener("keydown", handleEscapeKey);
  });

  return {
    leadingSashDragging,
    trailingSashDragging,
    leadingOvershoot,
    trailingOvershoot,
    sidebarVisible,
    sidebarFloating,
    leadingEdgeCurved,
    rightSidebarClosedAtRest,
    anySashDragging,
    effectiveLeading,
    effectiveTrailing,
    windowControlsStyle,
    stageTabsStyle,
    headerTrailingStyle,
    leadingSidebarStyle,
    rightSidebarStyle,
    handleLeadingSashDragging,
    handleTrailingSashDragging,
  };
}
