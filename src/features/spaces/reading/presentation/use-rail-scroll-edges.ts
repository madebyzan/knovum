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
  let syncFrame: number | undefined;

  function readEdges() {
    const el = scrollerRef.value;
    if (!el) {
      canScrollUp.value = false;
      canScrollDown.value = false;
      return;
    }
    const nextUp = el.scrollTop > EDGE_FADE_THRESHOLD_PX;
    const nextDown = el.scrollTop + el.clientHeight < el.scrollHeight - EDGE_FADE_THRESHOLD_PX;
    if (canScrollUp.value !== nextUp) canScrollUp.value = nextUp;
    if (canScrollDown.value !== nextDown) canScrollDown.value = nextDown;
  }

  function scheduleSync() {
    if (syncFrame !== undefined) return;
    syncFrame = requestAnimationFrame(() => {
      syncFrame = undefined;
      readEdges();
    });
  }

  function cancelPendingSync() {
    if (syncFrame === undefined) return;
    cancelAnimationFrame(syncFrame);
    syncFrame = undefined;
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
