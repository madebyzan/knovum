import { useVirtualizer } from "@tanstack/vue-virtual";
import { useEventListener, useRafFn } from "@vueuse/core";
import { computed, nextTick, onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { createVirtualizedRowMeasurer } from "../model/media/measure-virtualized-row";
import type { LiveTranscript } from "./conversation-transcript";

interface ConversationScrollOptions {
  rows: readonly { id: string }[];
  /** The transcript being streamed; every update to it is new content at the tail. */
  live: LiveTranscript | undefined;
  loadingOlder: boolean;
  scrollKey: string;
  savedScrollTop?: number | undefined;
}

/** A guess used only until a turn has been measured; every row reports its real height. */
const ESTIMATED_TURN_HEIGHT = 140;
const TAIL_THRESHOLD_PX = 48;
const USER_SCROLL_INTENT_MS = 250;
const INITIAL_TAIL_SETTLE_MS = 300;

export function useConversationScroll(
  scroller: MaybeRefOrGetter<HTMLDivElement | null>,
  props: ConversationScrollOptions,
  events: { loadOlder: () => void; remember: (key: string, top: number | undefined) => void },
) {
  const atTail = shallowRef(true);
  let lastScrollTop = 0;
  let olderScrollHeight: number | undefined;
  let olderScrollTop = 0;
  let restorePending = true;
  let userScrollIntentUntil = 0;
  let initialTailSettleUntil = 0;
  let pointerScrolling = false;

  const virtualizer = useVirtualizer(
    computed(() => ({
      count: props.rows.length,
      getScrollElement: () => toValue(scroller),
      getItemKey: (index) => props.rows[index]!.id,
      estimateSize: () => ESTIMATED_TURN_HEIGHT,
      overscan: 4,
    })),
  );
  const rows = computed(() => virtualizer.value.getVirtualItems());
  const totalSize = computed(() => virtualizer.value.getTotalSize());
  const measureElement = createVirtualizedRowMeasurer(() => virtualizer.value);

  function markUserScrollIntent() {
    userScrollIntentUntil = performance.now() + USER_SCROLL_INTENT_MS;
    initialTailSettleUntil = 0;
  }

  useEventListener(
    scroller,
    "wheel",
    (event: WheelEvent) => {
      if (event.deltaY < 0) markUserScrollIntent();
    },
    { passive: true },
  );
  useEventListener(scroller, "pointerdown", () => {
    pointerScrolling = true;
    markUserScrollIntent();
  });
  useEventListener(globalThis, "pointerup", () => {
    if (pointerScrolling) {
      pointerScrolling = false;
      markUserScrollIntent();
    }
  });
  useEventListener(scroller, "touchmove", markUserScrollIntent, { passive: true });

  function hasUserScrollIntent() {
    return pointerScrolling || performance.now() <= userScrollIntentUntil;
  }

  function updateScrollPosition() {
    const element = toValue(scroller);
    if (!element) return;
    const distanceToBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
    if (distanceToBottom < TAIL_THRESHOLD_PX) {
      atTail.value = true;
    } else if (element.scrollTop < lastScrollTop && hasUserScrollIntent()) {
      atTail.value = false;
    }
    lastScrollTop = element.scrollTop;
  }

  const tailScroll = useRafFn(
    () => {
      if (atTail.value) scrollToTail();
    },
    { immediate: false, once: true },
  );

  function scrollToTail() {
    tailScroll.pause();
    const element = toValue(scroller);
    if (element) {
      element.scrollTop = element.scrollHeight;
      lastScrollTop = element.scrollTop;
    }
    atTail.value = true;
  }

  function rememberPosition(key: string) {
    if (!key) return;
    const element = toValue(scroller);
    if (!element || atTail.value) {
      events.remember(key, undefined);
      return;
    }
    events.remember(key, element.scrollTop);
  }

  function restoreScrollPosition() {
    const element = toValue(scroller);
    if (!element) return;
    if (props.savedScrollTop === undefined) {
      scrollToTail();
      initialTailSettleUntil = performance.now() + INITIAL_TAIL_SETTLE_MS;
    } else {
      initialTailSettleUntil = 0;
      element.scrollTop = props.savedScrollTop;
      lastScrollTop = element.scrollTop;
      atTail.value = element.scrollHeight - element.scrollTop - element.clientHeight < TAIL_THRESHOLD_PX;
    }
    restorePending = false;
  }

  function loadOlder() {
    const element = toValue(scroller);
    if (element) {
      olderScrollHeight = element.scrollHeight;
      olderScrollTop = element.scrollTop;
    }
    events.loadOlder();
  }

  watch(
    totalSize,
    () => {
      const shouldFollowTail = props.live !== undefined || performance.now() <= initialTailSettleUntil;
      if (olderScrollHeight !== undefined || restorePending || !atTail.value || !shouldFollowTail) return;
      tailScroll.resume();
    },
    { flush: "post" },
  );
  async function preserveOlderScrollAnchor(previousHeight: number) {
    olderScrollHeight = undefined;
    await nextTick();
    const element = toValue(scroller);
    if (element) element.scrollTop = olderScrollTop + element.scrollHeight - previousHeight;
  }

  function turnScrollMode(
    count: number,
    live: LiveTranscript | undefined,
    previous: readonly [number, LiveTranscript | undefined] | undefined,
  ): "none" | "defer" | "start" | "settle" {
    if (live !== undefined && previous !== undefined && count > previous[0]) return "start";
    if (!atTail.value) return "none";
    return live === undefined && previous?.[1] !== undefined ? "settle" : "defer";
  }

  watch(
    () => [props.rows.length, props.live] as const,
    async ([count, live], previous) => {
      if (olderScrollHeight !== undefined) {
        await preserveOlderScrollAnchor(olderScrollHeight);
        return;
      }
      if (restorePending && count) {
        await nextTick();
        restoreScrollPosition();
        return;
      }
      const mode = turnScrollMode(count, live, previous);
      if (mode === "none") return;
      if (mode === "defer") {
        tailScroll.resume();
        return;
      }
      await nextTick();
      if (mode === "start" || atTail.value) scrollToTail();
    },
    { immediate: true },
  );
  watch(
    () => props.loadingOlder,
    async (loading) => {
      if (!loading) {
        await nextTick();
        olderScrollHeight = undefined;
      }
    },
  );
  watch(
    () => props.scrollKey,
    async (_, previousKey) => {
      if (previousKey !== undefined) rememberPosition(previousKey);
      restorePending = true;
      await nextTick();
      if (props.rows.length) restoreScrollPosition();
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    rememberPosition(props.scrollKey);
  });

  return { atTail, rows, totalSize, measureElement, updateScrollPosition, scrollToTail, loadOlder };
}
