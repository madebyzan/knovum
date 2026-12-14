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

  let resizeObserver: ResizeObserver | undefined;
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

  function reconnectObserver() {
    resizeObserver?.disconnect();
    const scroller = scrollerRef.value;
    const content = contentRef.value;
    if (!scroller || !content) {
      readEdges();
      return;
    }
    resizeObserver = new ResizeObserver(scheduleSync);
    resizeObserver.observe(scroller);
    resizeObserver.observe(content);
    scheduleSync();
  }

  function resetToTop() {
    scrollerRef.value?.scrollTo({ top: 0 });
    void nextTick(scheduleSync);
  }

  watch([scrollerRef, contentRef], reconnectObserver, { flush: "post" });

  onBeforeUnmount(() => {
    cancelPendingSync();
    resizeObserver?.disconnect();
  });

  return {
    canScrollUp,
    canScrollDown,
    scheduleSync,
    resetToTop,
  };
}
