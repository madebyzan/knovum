import { usePreferredReducedMotion } from "@vueuse/core";
import { computed, nextTick, onScopeDispose, shallowRef, watch, type Ref } from "vue";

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
  stage: Ref<HTMLElement | null>;
  stageTabs: Ref<HTMLElement | null>;
  headerTrailing: Ref<HTMLElement | null>;
  rightToggleSlot: Ref<HTMLElement | null>;
  rightSidebar: Ref<HTMLElement | null>;
  toolbarLeading: Ref<HTMLElement | null>;
}

interface WorkspaceLayoutMotionCallbacks {
  onMotionChange(animating: boolean): void;
  onExitRightSidebarExpanded(): void;
}

const DEFAULT_COLLAPSED_CONTROLS_PX = 174;
const PINNED_TABS_PADDING_PX = 8;
const RIGHT_TOGGLE_SLOT_PX = 32; // 1.75rem width + 0.25rem margin-left
const TRANSITION_SAFETY_MS = PANEL_MOTION.durationMs + 80;
const COLLAPSED_CONTROLS_WIDTH_CSS = "calc(var(--knovum-titlebar-navigation-padding-start) + 6rem)";

/**
 * Pure GPU-compositor FLIP motion controller for the 3-column workspace shell.
 * Every animated surface (`sidebarSurface`, `rightSidebar`, `stage`, `stageTabs`, `headerTrailing`,
 * `rightToggleSlot`, `toolbarLeading`) moves exclusively via GPU `transform` and `opacity` on one
 * CSS timing curve — zero per-frame layout reflow, zero JS rAF ticks, and zero icon jitter.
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
  const previewAnimating = shallowRef(false);

  // Committed layout geometry: held steady during GPU open slides and flipped once on frame 0 of close slides.
  const committedLeading = shallowRef(props.edges.leading);
  const committedTrailing = shallowRef(props.edges.trailing);
  const committedTabsPinned = shallowRef(props.sidebarPinned);
  const committedRightCollapsed = shallowRef(props.rightSidebarOpen);
  const committedControlsVisible = shallowRef(props.sidebarPinned || props.sidebarPreview);
  const committedControlsPinned = shallowRef(props.sidebarPinned);

  const anyAnimating = computed(
    () => leadingAnimating.value || trailingAnimating.value || previewAnimating.value,
  );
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
    Math.max(0, committedLeading.value - leadingOvershoot.value.offsetPx),
  );
  const effectiveTrailing = computed(() =>
    Math.max(0, committedTrailing.value - trailingOvershoot.value.offsetPx),
  );

  let motionGeneration = 0;
  let warmFrameId: number | undefined;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let removeTransitionListener: (() => void) | undefined;

  function emitMotionState() {
    callbacks.onMotionChange(
      leadingSashDragging.value ||
        trailingSashDragging.value ||
        leadingAnimating.value ||
        trailingAnimating.value,
    );
  }

  function clearPendingMotionHandles() {
    if (warmFrameId !== undefined) {
      cancelAnimationFrame(warmFrameId);
      warmFrameId = undefined;
    }
    if (settleTimer !== undefined) {
      clearTimeout(settleTimer);
      settleTimer = undefined;
    }
    removeTransitionListener?.();
    removeTransitionListener = undefined;
  }

  function measureCollapsedControlsPx(): number {
    const root = elements.root.value;
    if (!root || typeof getComputedStyle !== "function") return DEFAULT_COLLAPSED_CONTROLS_PX;
    const raw = getComputedStyle(root)
      .getPropertyValue("--knovum-titlebar-navigation-padding-start")
      .trim();
    const startPx = Number.parseFloat(raw);
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    if (Number.isFinite(startPx)) return Math.round(startPx + 6 * rootFontSize);
    return DEFAULT_COLLAPSED_CONTROLS_PX;
  }

  function animatedElements(): (HTMLElement | null)[] {
    return [
      elements.sidebarSurface.value,
      elements.stage.value,
      elements.stageTabs.value,
      elements.headerTrailing.value,
      elements.rightToggleSlot.value,
      elements.rightSidebar.value,
      elements.toolbarLeading.value,
    ];
  }

  function clearAllInlineMotionStyles() {
    const stage = elements.stage.value;
    const stageTabs = elements.stageTabs.value;
    const headerTrailing = elements.headerTrailing.value;
    const rightToggleSlot = elements.rightToggleSlot.value;
    const toolbarLeading = elements.toolbarLeading.value;
    const sidebarSurface = elements.sidebarSurface.value;
    const rightSidebar = elements.rightSidebar.value;

    for (const el of animatedElements()) {
      if (el) el.classList.remove("is-gpu-transitioning");
    }
    if (stage) {
      stage.style.transform = "";
      stage.style.left = `${props.edges.leading}px`;
      stage.style.right = `${props.edges.trailing}px`;
    }
    if (stageTabs) stageTabs.style.transform = "";
    if (headerTrailing) headerTrailing.style.transform = "";
    if (rightToggleSlot) rightToggleSlot.style.opacity = "";
    if (toolbarLeading) toolbarLeading.style.transform = "";
    if (sidebarSurface) {
      sidebarSurface.style.transform = `translate3d(${props.edges.sidebar - props.sidebarWidth}px, 0, 0)`;
    }
    if (rightSidebar) {
      rightSidebar.style.transform = props.rightSidebarExpanded
        ? ""
        : `translate3d(${props.rightSidebarWidth - props.edges.trailing}px, 0, 0)`;
    }
  }

  function commitRestingLayout() {
    committedLeading.value = props.edges.leading;
    committedTrailing.value = props.edges.trailing;
    committedTabsPinned.value = props.sidebarPinned;
    committedRightCollapsed.value = props.rightSidebarOpen;
    committedControlsVisible.value = props.sidebarPinned || props.sidebarPreview;
    committedControlsPinned.value = props.sidebarPinned;
  }

  function settleMotion() {
    motionGeneration += 1;
    clearPendingMotionHandles();
    commitRestingLayout();
    clearAllInlineMotionStyles();
    leadingAnimating.value = false;
    trailingAnimating.value = false;
    previewAnimating.value = false;
    emitMotionState();
  }

  function canAnimate(): boolean {
    if (reducedMotion.value === "reduce" || anySashDragging.value) return false;
    const root = elements.root.value;
    return Boolean(root && root.clientWidth > 0);
  }

  function runGpuTransition(
    driverEl: HTMLElement | null,
    setupStart: () => void,
    applyTarget: () => void,
    deferOneFrame = false,
  ) {
    const generation = ++motionGeneration;
    clearPendingMotionHandles();

    for (const el of animatedElements()) {
      if (el) el.classList.remove("is-gpu-transitioning");
    }
    setupStart();

    const startSlide = () => {
      warmFrameId = undefined;
      if (generation !== motionGeneration) return;
      const root = elements.root.value;
      // Single synchronous reflow to commit start transforms before enabling GPU compositor transitions.
      if (root) void root.offsetWidth;

      for (const el of animatedElements()) {
        if (el) el.classList.add("is-gpu-transitioning");
      }
      applyTarget();

      const onEnd = (event: TransitionEvent) => {
        if (event.target !== driverEl || event.propertyName !== "transform") return;
        if (generation === motionGeneration) settleMotion();
      };
      if (driverEl) {
        driverEl.addEventListener("transitionend", onEnd);
        removeTransitionListener = () => driverEl.removeEventListener("transitionend", onEnd);
      }
      settleTimer = setTimeout(() => {
        if (generation === motionGeneration) settleMotion();
      }, TRANSITION_SAFETY_MS);
    };

    if (deferOneFrame) {
      warmFrameId = requestAnimationFrame(startSlide);
    } else {
      startSlide();
    }
  }

  async function animateLeadingToggle(opening: boolean, fromPreview: boolean) {
    const width = props.sidebarWidth;
    const collapsedPx = measureCollapsedControlsPx();
    const tabsCounterDelta = collapsedPx - PINNED_TABS_PADDING_PX;
    const toolbarDelta =
      (opening && fromPreview) || (!opening && props.sidebarPreview)
        ? 0
        : Math.max(width, 160) - collapsedPx;
    const sidebarSurface = elements.sidebarSurface.value;
    const primaryStage = props.rightSidebarExpanded ? elements.rightSidebar.value : elements.stage.value;
    const stageTabs = elements.stageTabs.value;
    const headerTrailing = elements.headerTrailing.value;
    const toolbarLeading = elements.toolbarLeading.value;
    const driverEl = opening && fromPreview ? primaryStage : sidebarSurface;

    leadingAnimating.value = true;
    emitMotionState();

    if (opening) {
      // Keep `<main>` (or expanded right sidebar) at its pre-open width; push on GPU and commit on transitionend.
      const sidebarStartX = fromPreview ? 0 : -width;
      runGpuTransition(
        driverEl,
        () => {
          if (sidebarSurface) sidebarSurface.style.transform = `translate3d(${sidebarStartX}px, 0, 0)`;
          if (primaryStage) primaryStage.style.transform = "translate3d(0px, 0, 0)";
          if (!props.rightSidebarExpanded && stageTabs) stageTabs.style.transform = "translate3d(0px, 0, 0)";
          if (!props.rightSidebarExpanded && headerTrailing) {
            headerTrailing.style.transform = "translate3d(0px, 0, 0)";
          }
          if (toolbarLeading && toolbarDelta !== 0) {
            toolbarLeading.style.transform = "translate3d(0px, 0, 0)";
          }
        },
        () => {
          if (sidebarSurface) sidebarSurface.style.transform = "translate3d(0px, 0, 0)";
          if (primaryStage) primaryStage.style.transform = `translate3d(${width}px, 0, 0)`;
          if (!props.rightSidebarExpanded && stageTabs) {
            stageTabs.style.transform = `translate3d(${-tabsCounterDelta}px, 0, 0)`;
          }
          if (!props.rightSidebarExpanded && headerTrailing) {
            headerTrailing.style.transform = `translate3d(${-width}px, 0, 0)`;
          }
          if (toolbarLeading && toolbarDelta !== 0) {
            toolbarLeading.style.transform = `translate3d(${toolbarDelta}px, 0, 0)`;
          }
        },
      );
      return;
    }

    // Closing: commit full-width `<main>` once up front, FLIP to pre-close GPU coordinates, then glide to 0.
    commitRestingLayout();
    await nextTick();
    runGpuTransition(
      sidebarSurface,
      () => {
        if (sidebarSurface) sidebarSurface.style.transform = "translate3d(0px, 0, 0)";
        if (primaryStage) primaryStage.style.transform = `translate3d(${width}px, 0, 0)`;
        if (!props.rightSidebarExpanded && stageTabs) {
          stageTabs.style.transform = `translate3d(${-tabsCounterDelta}px, 0, 0)`;
        }
        if (!props.rightSidebarExpanded && headerTrailing) {
          headerTrailing.style.transform = `translate3d(${-width}px, 0, 0)`;
        }
        if (toolbarLeading && toolbarDelta !== 0) {
          toolbarLeading.style.transform = `translate3d(${toolbarDelta}px, 0, 0)`;
        }
      },
      () => {
        if (sidebarSurface) sidebarSurface.style.transform = `translate3d(${-width}px, 0, 0)`;
        if (primaryStage) primaryStage.style.transform = "translate3d(0px, 0, 0)";
        if (!props.rightSidebarExpanded && stageTabs) stageTabs.style.transform = "translate3d(0px, 0, 0)";
        if (!props.rightSidebarExpanded && headerTrailing) {
          headerTrailing.style.transform = "translate3d(0px, 0, 0)";
        }
        if (toolbarLeading && toolbarDelta !== 0) {
          toolbarLeading.style.transform = "translate3d(0px, 0, 0)";
        }
      },
    );
  }

  async function animateTrailingToggle(opening: boolean, coldMount: boolean) {
    const width = props.rightSidebarWidth;
    const trailingShift = Math.max(0, width - RIGHT_TOGGLE_SLOT_PX);
    const rightSidebar = elements.rightSidebar.value;
    const headerTrailing = elements.headerTrailing.value;
    const rightToggleSlot = elements.rightToggleSlot.value;

    trailingAnimating.value = true;
    emitMotionState();

    if (opening) {
      // Keep `<main>` at full width while the right sidebar glides over on GPU; `headerTrailing`
      // tracks smoothly left in one monotonic vector with zero width-squish jitter.
      runGpuTransition(
        rightSidebar,
        () => {
          if (rightSidebar) rightSidebar.style.transform = `translate3d(${width}px, 0, 0)`;
          if (headerTrailing) headerTrailing.style.transform = "translate3d(0px, 0, 0)";
          if (rightToggleSlot) rightToggleSlot.style.opacity = "1";
        },
        () => {
          if (rightSidebar) rightSidebar.style.transform = "translate3d(0px, 0, 0)";
          if (headerTrailing) headerTrailing.style.transform = `translate3d(${-trailingShift}px, 0, 0)`;
          if (rightToggleSlot) rightToggleSlot.style.opacity = "0";
        },
        coldMount,
      );
      return;
    }

    // Closing: commit full-width `<main>` + uncollapsed toggle slot once up front, FLIP `headerTrailing`
    // to its exact pre-close pixel, then glide right in GPU lockstep with the retreating right sidebar.
    commitRestingLayout();
    await nextTick();
    runGpuTransition(
      rightSidebar,
      () => {
        if (rightSidebar) rightSidebar.style.transform = "translate3d(0px, 0, 0)";
        if (headerTrailing) headerTrailing.style.transform = `translate3d(${-trailingShift}px, 0, 0)`;
        if (rightToggleSlot) rightToggleSlot.style.opacity = "0";
      },
      () => {
        if (rightSidebar) rightSidebar.style.transform = `translate3d(${width}px, 0, 0)`;
        if (headerTrailing) headerTrailing.style.transform = "translate3d(0px, 0, 0)";
        if (rightToggleSlot) rightToggleSlot.style.opacity = "1";
      },
    );
  }

  function animatePreviewToggle(opening: boolean) {
    const width = props.sidebarWidth;
    const sidebarSurface = elements.sidebarSurface.value;
    previewAnimating.value = true;
    commitRestingLayout();
    runGpuTransition(
      sidebarSurface,
      () => {
        if (sidebarSurface) {
          sidebarSurface.style.transform = `translate3d(${opening ? -width : 0}px, 0, 0)`;
        }
      },
      () => {
        if (sidebarSurface) {
          sidebarSurface.style.transform = `translate3d(${opening ? 0 : -width}px, 0, 0)`;
        }
      },
    );
  }

  let prevPinned = props.sidebarPinned;
  let prevPreview = props.sidebarPreview;
  let prevRightOpen = props.rightSidebarOpen;
  let prevRightMounted = props.rightSidebarContentMounted;

  watch(
    [
      () => props.sidebarPinned,
      () => props.sidebarPreview,
      () => props.rightSidebarOpen,
      () => props.rightSidebarContentMounted,
      () => props.edges.leading,
      () => props.edges.sidebar,
      () => props.edges.trailing,
    ],
    ([pinned, preview, rightOpen, rightMounted]) => {
      if (!pinned && prevPinned) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
      if (!rightOpen && prevRightOpen) trailingOvershoot.value = { offsetPx: 0, progress: 0 };

      const wasPreview = prevPreview;
      const pinnedChanged = pinned !== prevPinned;
      const rightOpenChanged = rightOpen !== prevRightOpen;
      const previewChanged = preview !== prevPreview && !pinned;
      const coldRightMount = rightOpen && !prevRightMounted;

      prevPinned = pinned;
      prevPreview = preview;
      prevRightOpen = rightOpen;
      prevRightMounted = rightMounted;

      if (!canAnimate()) {
        settleMotion();
        return;
      }

      // If both panels toggle simultaneously (e.g. responsive guard), settle cleanly without fighting transforms.
      if (pinnedChanged && rightOpenChanged) {
        settleMotion();
        return;
      }

      if (pinnedChanged) {
        if (anyAnimating.value) settleMotion();
        void animateLeadingToggle(pinned, wasPreview);
      } else if (rightOpenChanged) {
        if (anyAnimating.value) settleMotion();
        void animateTrailingToggle(rightOpen, coldRightMount);
      } else if (previewChanged) {
        if (anyAnimating.value) settleMotion();
        animatePreviewToggle(preview);
      } else if (!anyAnimating.value) {
        commitRestingLayout();
      }
    },
    { flush: "post" },
  );

  const stageStyle = computed(() => ({
    left: `${effectiveLeading.value}px`,
    right: `${effectiveTrailing.value}px`,
  }));

  const windowControlsStyle = computed(() => {
    if (!committedControlsVisible.value) {
      return { width: COLLAPSED_CONTROLS_WIDTH_CSS };
    }
    const widthPx = committedControlsPinned.value
      ? Math.max(effectiveLeading.value, 160)
      : props.sidebarWidth;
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
    if (active && anyAnimating.value) settleMotion();
    leadingSashDragging.value = active;
    if (!active) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
    emitMotionState();
  }

  function handleTrailingSashDragging(active: boolean) {
    if (active && anyAnimating.value) settleMotion();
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
    clearPendingMotionHandles();
    globalThis.removeEventListener("keydown", handleEscapeKey);
  });

  return {
    leadingSashDragging,
    trailingSashDragging,
    leadingOvershoot,
    trailingOvershoot,
    anyAnimating,
    trailingAnimating,
    committedTabsPinned,
    committedRightCollapsed,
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
