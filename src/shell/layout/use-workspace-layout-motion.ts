import { usePreferredReducedMotion } from "@vueuse/core";
import { computed, onScopeDispose, onUpdated, shallowRef, watch, type Ref } from "vue";

import { createPanelMotionClock, type PanelMotionSnapshot } from "./panel-motion-clock";
import type { WorkspaceEdges } from "./use-workspace-edges";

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
  sidebarSlot: Ref<HTMLElement | null>;
  sidebarSurface: Ref<HTMLElement | null>;
  stage: Ref<HTMLElement | null>;
  stageTabs: Ref<HTMLElement | null>;
  rightToggleSlot: Ref<HTMLElement | null>;
  rightSidebar: Ref<HTMLElement | null>;
  windowControls: Ref<HTMLElement | null>;
}

interface WorkspaceLayoutMotionCallbacks {
  onMotionChange(animating: boolean): void;
  onExitRightSidebarExpanded(): void;
}

const DEFAULT_COLLAPSED_CONTROLS_PX = 174;
const PINNED_TABS_PADDING_PX = 8;
const RIGHT_TOGGLE_WIDTH_PX = 28;
const RIGHT_TOGGLE_MARGIN_PX = 4;
const COLLAPSED_CONTROLS_WIDTH_CSS = "calc(var(--knovum-titlebar-navigation-padding-start) + 6rem)";

/**
 * Owns synchronized single-clock 3-column panel motion, sash dragging/overshoot state,
 * resting inline geometry styles, and Escape-key exit for WorkspaceLayout.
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

  function measureCollapsedControlsPx(): number {
    const root = elements.root.value;
    if (!root || typeof getComputedStyle !== "function") return DEFAULT_COLLAPSED_CONTROLS_PX;
    const raw = getComputedStyle(root).getPropertyValue("--knovum-titlebar-navigation-padding-start").trim();
    const startPx = Number.parseFloat(raw);
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    if (Number.isFinite(startPx)) return Math.round(startPx + 6 * rootFontSize);
    return DEFAULT_COLLAPSED_CONTROLS_PX;
  }

  function buildTargetSnapshot(): PanelMotionSnapshot {
    const collapsedPx = measureCollapsedControlsPx();
    const visible = props.sidebarPinned || props.sidebarPreview;
    const controlsWidth = visible
      ? Math.max(props.sidebarPinned ? effectiveLeading.value : props.sidebarWidth, 160)
      : collapsedPx;
    return {
      leading: effectiveLeading.value,
      sidebar: Math.max(0, props.edges.sidebar - leadingOvershoot.value.offsetPx),
      trailing: effectiveTrailing.value,
      curve: props.sidebarPinned || props.edges.leading > 0 ? 1 : 0,
      rightToggle: props.rightSidebarOpen ? 0 : 1,
      controlsWidth,
    };
  }

  function applyImperativeFrame(frame: PanelMotionSnapshot) {
    const collapsedPx = measureCollapsedControlsPx();
    const sidebarSlot = elements.sidebarSlot.value;
    const sidebarSurface = elements.sidebarSurface.value;
    const stage = elements.stage.value;
    const stageTabs = elements.stageTabs.value;
    const rightToggleSlot = elements.rightToggleSlot.value;
    const rightSidebar = elements.rightSidebar.value;
    const windowControls = elements.windowControls.value;

    if (sidebarSlot) {
      sidebarSlot.style.setProperty("--workspace-leading-edge", `${frame.leading}px`);
    }
    if (sidebarSurface) {
      sidebarSurface.style.transform = `translate3d(${frame.sidebar - props.sidebarWidth}px, 0, 0)`;
    }
    if (stage) {
      stage.style.left = `${frame.leading}px`;
      stage.style.right = `${frame.trailing}px`;
      stage.style.setProperty("--stage-curve-progress", String(frame.curve));
    }
    if (stageTabs) {
      const leadRatio = props.sidebarWidth > 0 ? Math.min(1, Math.max(0, frame.leading / props.sidebarWidth)) : 0;
      const padLeft = Math.round(collapsedPx + (PINNED_TABS_PADDING_PX - collapsedPx) * leadRatio);
      stageTabs.style.paddingLeft = `${padLeft}px`;
    }
    if (windowControls) {
      windowControls.style.width = `${frame.controlsWidth}px`;
    }
    if (rightToggleSlot) {
      rightToggleSlot.style.width = `${Math.round(RIGHT_TOGGLE_WIDTH_PX * frame.rightToggle)}px`;
      rightToggleSlot.style.marginLeft = `${Math.round(RIGHT_TOGGLE_MARGIN_PX * frame.rightToggle)}px`;
      rightToggleSlot.style.opacity = String(frame.rightToggle);
    }
    if (rightSidebar) {
      if (props.rightSidebarExpanded) {
        rightSidebar.style.left = `${frame.leading}px`;
        rightSidebar.style.setProperty("--stage-curve-progress", String(frame.curve));
      } else {
        rightSidebar.style.transform = `translate3d(${props.rightSidebarWidth - frame.trailing}px, 0, 0)`;
      }
    }
  }

  function clearImperativeOverrides() {
    const stageTabs = elements.stageTabs.value;
    const rightToggleSlot = elements.rightToggleSlot.value;
    const stage = elements.stage.value;
    const rightSidebar = elements.rightSidebar.value;
    const windowControls = elements.windowControls.value;
    if (stageTabs) stageTabs.style.paddingLeft = "";
    if (rightToggleSlot) {
      rightToggleSlot.style.width = "";
      rightToggleSlot.style.marginLeft = "";
      rightToggleSlot.style.opacity = "";
    }
    if (stage) stage.style.removeProperty("--stage-curve-progress");
    if (rightSidebar) {
      rightSidebar.style.removeProperty("--stage-curve-progress");
      if (props.rightSidebarExpanded) rightSidebar.style.left = "";
    }
    if (windowControls && !sidebarVisible.value) {
      windowControls.style.width = COLLAPSED_CONTROLS_WIDTH_CSS;
    }
  }

  const clock = createPanelMotionClock({
    onFrame: applyImperativeFrame,
    onComplete: (settled) => {
      applyImperativeFrame(settled);
      clearImperativeOverrides();
      leadingAnimating.value = false;
      trailingAnimating.value = false;
      previewAnimating.value = false;
      emitMotionState();
    },
  });

  function canRunVisualClock(): boolean {
    if (reducedMotion.value === "reduce") return false;
    if (anySashDragging.value) return false;
    const root = elements.root.value;
    // Skip rAF interception in headless/jsdom environments where layout dimensions are 0.
    return Boolean(root && root.clientWidth > 0);
  }

  let lastCommitted = buildTargetSnapshot();
  clock.sync(lastCommitted);

  function triggerClockTransition(
    tracks: { leading?: boolean; trailing?: boolean; preview?: boolean },
    deferOneFrame = false,
  ) {
    const nextTarget = buildTargetSnapshot();
    if (!canRunVisualClock()) {
      clock.sync(nextTarget);
      lastCommitted = nextTarget;
      leadingAnimating.value = false;
      trailingAnimating.value = false;
      previewAnimating.value = false;
      emitMotionState();
      return;
    }
    const origin = clock.isRunning() ? clock.current() : lastCommitted;
    if (tracks.leading) leadingAnimating.value = true;
    if (tracks.trailing) trailingAnimating.value = true;
    if (tracks.preview) previewAnimating.value = true;

    const started = clock.animateTo(nextTarget, origin, deferOneFrame);
    lastCommitted = nextTarget;
    if (!started) {
      clearImperativeOverrides();
      leadingAnimating.value = false;
      trailingAnimating.value = false;
      previewAnimating.value = false;
    }
    emitMotionState();
  }

  let prevPinned = props.sidebarPinned;
  let prevPreview = props.sidebarPreview;
  let prevRightOpen = props.rightSidebarOpen;
  let prevRightMounted = props.rightSidebarContentMounted;

  // Single post-flush watcher guarantees transitions start synchronously before browser paint
  // (after Vue's DOM patch) with zero watcher-order races or 1-frame target flashes.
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

      const pinnedChanged = pinned !== prevPinned;
      const rightOpenChanged = rightOpen !== prevRightOpen;
      const previewChanged = preview !== prevPreview && !pinned;
      const coldRightMount = rightOpen && !prevRightMounted;

      prevPinned = pinned;
      prevPreview = preview;
      prevRightOpen = rightOpen;
      prevRightMounted = rightMounted;

      if (pinnedChanged || rightOpenChanged || previewChanged) {
        triggerClockTransition(
          { leading: pinnedChanged, trailing: rightOpenChanged, preview: previewChanged },
          rightOpenChanged && coldRightMount,
        );
      } else if (!clock.isRunning()) {
        lastCommitted = buildTargetSnapshot();
        clock.sync(lastCommitted);
      }
    },
    { flush: "post" },
  );

  // If Vue re-renders WorkspaceLayout mid-flight (e.g., class/toggle slot update), keep the
  // imperative clock frame pinned synchronously before paint so inline styles never flash.
  onUpdated(() => {
    const active = clock.isRunning() ? clock.current() : undefined;
    if (active) applyImperativeFrame(active);
  });

  const stageStyle = computed(() => ({
    left: `${effectiveLeading.value}px`,
    right: `${effectiveTrailing.value}px`,
  }));

  const windowControlsStyle = computed(() => {
    if (!sidebarVisible.value) {
      return { width: COLLAPSED_CONTROLS_WIDTH_CSS };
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
    if (active) {
      clock.stop();
      clearImperativeOverrides();
      leadingAnimating.value = false;
      previewAnimating.value = false;
    }
    leadingSashDragging.value = active;
    if (!active) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
    emitMotionState();
  }

  function handleTrailingSashDragging(active: boolean) {
    if (active) {
      clock.stop();
      clearImperativeOverrides();
      trailingAnimating.value = false;
    }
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
    clock.stop();
    globalThis.removeEventListener("keydown", handleEscapeKey);
  });

  return {
    leadingSashDragging,
    trailingSashDragging,
    leadingOvershoot,
    trailingOvershoot,
    anyAnimating,
    trailingAnimating,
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
