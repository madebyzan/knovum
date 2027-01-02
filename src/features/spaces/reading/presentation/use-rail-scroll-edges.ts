import { useResizeObserver } from "@vueuse/core";
import { nextTick, onBeforeUnmount, shallowRef, watch, type Ref } from "vue";

const EDGE_FADE_THRESHOLD_PX = 4;

/**
 * Tracks whether a scrollable container has content above or below its visible viewport,
 * coalescing scroll and ResizeObserver notifications onto a single animation frame.
 */
export function useRailScrollEdges(
  scrollerRef: Readonly<Ref<HTMLDivElement | null>>,
  contentRef: Readonly<Ref<HTMLDivElement | null>>,
) {
  const canScrollUp = shallowRef(false);
  const canScrollDown = shallowRef(false);

  let syncFrameId: number | undefined;

  function readEdges() {
    const scroller = scrollerRef.value;
    if (!scroller) {
      canScrollUp.value = false;
      canScrollDown.value = false;
      return;
    }
    const hasOverflowAbove = scroller.scrollTop > EDGE_FADE_THRESHOLD_PX;
    const hasOverflowBelow =
      scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - EDGE_FADE_THRESHOLD_PX;
    if (canScrollUp.value !== hasOverflowAbove) canScrollUp.value = hasOverflowAbove;
    if (canScrollDown.value !== hasOverflowBelow) canScrollDown.value = hasOverflowBelow;
  }

  function scheduleSync() {
    if (syncFrameId !== undefined) return;
    syncFrameId = requestAnimationFrame(() => {
      syncFrameId = undefined;
      readEdges();
    });
  }

  function cancelPendingSync() {
    if (syncFrameId === undefined) return;
    cancelAnimationFrame(syncFrameId);
    syncFrameId = undefined;
  }

  function resetToTop() {
    scrollerRef.value?.scrollTo({ top: 0 });
    void nextTick(scheduleSync);
  }

  useResizeObserver([scrollerRef, contentRef], scheduleSync);

  watch(
    [scrollerRef, contentRef],
    ([scroller, content]) => {
      if (!scroller || !content) readEdges();
      else scheduleSync();
    },
    { flush: "post" },
  );

  onBeforeUnmount(cancelPendingSync);

  return {
    canScrollUp,
    canScrollDown,
    scheduleSync,
    resetToTop,
  };
}
