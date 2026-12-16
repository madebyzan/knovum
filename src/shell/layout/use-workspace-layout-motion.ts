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
  leadingSlot: Ref<HTMLElement | null>;
  trailingSlot: Ref<HTMLElement | null>;
  sidebarSurface: Ref<HTMLElement | null>;
}

interface WorkspaceLayoutMotionCallbacks {
  onMotionChange(animating: boolean): void;
  onExitRightSidebarExpanded(): void;
}

const TRANSITION_SAFETY_MS = PANEL_MOTION.durationMs + 80;
const COLLAPSED_CONTROLS_WIDTH_CSS = "calc(var(--knovum-titlebar-navigation-padding-start) + 6rem)";

/**
 * Pure declarative CSS 3-column layout state controller.
 *
 * All open/close animations are driven exclusively by native CSS Flexbox transitions on the outer
 * sidebar slots (`width`) and floating preview (`transform`), with zero JS rAF ticks, zero FLIP
 * `offsetWidth` reflows, and zero `will-change: transform` layer promotion on `<main>`.
 *
 * This composable only derives declarative layout geometry, tracks transition completion for
 * `workspaceLayoutMotionKey` (so heavy canvas/reader ResizeObservers defer until rest), and
 * manages live sash drag overshoot + Escape-to-exit fullscreen.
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

  function createTransitionTracker(flag: Ref<boolean>, propertyName: "width" | "transform") {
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
          if (event.target === targetEl && event.propertyName === propertyName) stop();
        };
        targetEl.addEventListener("transitionend", onEnd);
        cleanupListener = () => targetEl.removeEventListener("transitionend", onEnd);
      }
      timer = setTimeout(stop, TRANSITION_SAFETY_MS);
    }

    return { start, stop };
  }

  const leadingTracker = createTransitionTracker(leadingAnimating, "width");
  const trailingTracker = createTransitionTracker(trailingAnimating, "width");
  const previewTracker = createTransitionTracker(previewAnimating, "transform");

  watch(
    () => props.sidebarPinned,
    (pinned, prevPinned) => {
      if (!pinned && prevPinned) leadingOvershoot.value = { offsetPx: 0, progress: 0 };
      previewTracker.stop();
      leadingTracker.start(elements.leadingSlot.value);
    },
  );

  watch(
    () => props.rightSidebarOpen,
    (open, prevOpen) => {
      if (!open && prevOpen) trailingOvershoot.value = { offsetPx: 0, progress: 0 };
      if (props.rightSidebarExpanded) return;
      trailingTracker.start(elements.trailingSlot.value);
    },
  );

  watch(
    () => props.sidebarPreview,
    () => {
      if (!props.sidebarPinned) previewTracker.start(elements.sidebarSurface.value);
    },
  );

  const windowControlsStyle = computed(() => {
    if (!sidebarVisible.value) return { width: COLLAPSED_CONTROLS_WIDTH_CSS };
    const widthPx = props.sidebarPinned
      ? Math.max(effectiveLeading.value, 160)
      : props.sidebarWidth;
    return { width: `${widthPx}px` };
  });

  const leadingSidebarStyle = computed(() => ({
    opacity:
      leadingOvershoot.value.progress > 0
        ? String(1 - leadingOvershoot.value.progress * 0.25)
        : undefined,
  }));

  const trailingSlotStyle = computed(() => {
    if (props.rightSidebarExpanded) return undefined;
    return { width: `${effectiveTrailing.value}px` };
  });

  const rightSidebarStyle = computed(() => {
    if (props.rightSidebarExpanded) return undefined;
    return {
      width: `${props.rightSidebarWidth}px`,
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
    previewTracker.stop();
    globalThis.removeEventListener("keydown", handleEscapeKey);
  });

  return {
    leadingSashDragging,
    trailingSashDragging,
    leadingOvershoot,
    trailingOvershoot,
    previewAnimating,
    sidebarVisible,
    sidebarFloating,
    leadingEdgeCurved,
    rightSidebarClosedAtRest,
    anySashDragging,
    effectiveLeading,
    effectiveTrailing,
    windowControlsStyle,
    leadingSidebarStyle,
    trailingSlotStyle,
    rightSidebarStyle,
    handleLeadingSashDragging,
    handleTrailingSashDragging,
  };
}
