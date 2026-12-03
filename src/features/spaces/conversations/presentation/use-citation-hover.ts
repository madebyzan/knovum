import { useTimeoutFn } from "@vueuse/core";
import { onBeforeUnmount, shallowRef, type CSSProperties, type Ref } from "vue";

import { findCitationTrigger } from "../../knowledge/model/citation-trigger";
import type { GroundedCitation } from "../../knowledge/model/schema/grounded-citation";

export const CITATION_HOVER_OPEN_DELAY_MS = 320;
export const CITATION_HOVER_CLOSE_DELAY_MS = 180;
/** Shorter, so moving between pills in one answer reads as one continuous action. */
const CITATION_HOVER_SWITCH_DELAY_MS = 120;
const PREVIEW_WIDTH = 304;
const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 6;
const TOP_FLIP_THRESHOLD = 168;

export interface CitationPreviewState {
  citation: GroundedCitation;
  placement: "top" | "bottom";
  style: CSSProperties;
}

function positionForRect(rect: DOMRect): { placement: "top" | "bottom"; style: CSSProperties } {
  const viewportWidth = globalThis.innerWidth || 1280;
  const viewportHeight = globalThis.innerHeight || 800;
  const centerX = rect.left + rect.width / 2;
  const left = Math.min(
    Math.max(VIEWPORT_MARGIN, centerX - PREVIEW_WIDTH / 2),
    Math.max(VIEWPORT_MARGIN, viewportWidth - PREVIEW_WIDTH - VIEWPORT_MARGIN),
  );
  if (rect.top < TOP_FLIP_THRESHOLD) {
    return {
      placement: "bottom",
      style: { left: `${Math.round(left)}px`, top: `${Math.round(rect.bottom + ANCHOR_GAP)}px` },
    };
  }
  return {
    placement: "top",
    style: {
      left: `${Math.round(left)}px`,
      bottom: `${Math.round(viewportHeight - rect.top + ANCHOR_GAP)}px`,
    },
  };
}

function citationTriggerFrom(target: EventTarget | null): HTMLElement | null {
  return findCitationTrigger(target)?.element ?? null;
}

/**
 * Manages a delayed, pointer-bridged preview for inline `[data-citation-index]` pills inside
 * streamed Markdown answers. Global dismiss listeners stay detached while no preview is open.
 */
export function useCitationHover(citations: Ref<readonly GroundedCitation[]>) {
  const active = shallowRef<CitationPreviewState>();
  let pendingTrigger: HTMLElement | undefined;
  let listenersAttached = false;

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") dismiss();
  }

  function onViewportChange() {
    dismiss();
  }

  function attachDismissListeners() {
    if (listenersAttached) return;
    listenersAttached = true;
    globalThis.addEventListener("keydown", onKeyDown);
    globalThis.addEventListener("scroll", onViewportChange, true);
    globalThis.addEventListener("resize", onViewportChange);
  }

  function detachDismissListeners() {
    if (!listenersAttached) return;
    listenersAttached = false;
    globalThis.removeEventListener("keydown", onKeyDown);
    globalThis.removeEventListener("scroll", onViewportChange, true);
    globalThis.removeEventListener("resize", onViewportChange);
  }

  const pendingOpen = useTimeoutFn(
    () => {
      const trigger = pendingTrigger;
      if (trigger?.isConnected) showForTrigger(trigger);
    },
    () => (active.value ? CITATION_HOVER_SWITCH_DELAY_MS : CITATION_HOVER_OPEN_DELAY_MS),
    { immediate: false },
  );
  const pendingClose = useTimeoutFn(
    () => {
      active.value = undefined;
      detachDismissListeners();
    },
    CITATION_HOVER_CLOSE_DELAY_MS,
    { immediate: false },
  );

  function dismiss() {
    pendingOpen.stop();
    pendingClose.stop();
    pendingTrigger = undefined;
    active.value = undefined;
    detachDismissListeners();
  }

  function showForTrigger(trigger: HTMLElement) {
    const index = findCitationTrigger(trigger)?.index;
    const citation = index !== undefined ? citations.value.find((item) => item.index === index) : undefined;
    if (!citation) return;
    const { placement, style } = positionForRect(trigger.getBoundingClientRect());
    active.value = { citation, placement, style };
    attachDismissListeners();
  }

  function scheduleOpen(trigger: HTMLElement) {
    pendingClose.stop();
    const index = findCitationTrigger(trigger)?.index;
    if (index === undefined) return;
    if (active.value?.citation.index === index) {
      showForTrigger(trigger);
      return;
    }
    if (pendingTrigger === trigger && pendingOpen.isPending.value) return;
    pendingTrigger = trigger;
    pendingOpen.start();
  }

  function scheduleClose() {
    pendingOpen.stop();
    pendingTrigger = undefined;
    if (active.value) pendingClose.start();
  }

  function onBodyPointerOver(event: PointerEvent) {
    const trigger = citationTriggerFrom(event.target);
    if (trigger) scheduleOpen(trigger);
  }

  function onBodyPointerOut(event: PointerEvent) {
    const trigger = citationTriggerFrom(event.target);
    if (!trigger) return;
    if (citationTriggerFrom(event.relatedTarget) === trigger) return;
    scheduleClose();
  }

  function onPreviewPointerEnter() {
    pendingClose.stop();
  }

  onBeforeUnmount(dismiss);

  return {
    active,
    dismiss,
    onBodyPointerOver,
    onBodyPointerOut,
    onPreviewPointerEnter,
    onPreviewPointerLeave: scheduleClose,
  };
}
