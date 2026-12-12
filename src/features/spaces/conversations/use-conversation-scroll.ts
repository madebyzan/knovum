import { useVirtualizer } from "@tanstack/vue-virtual";
import { useRafFn } from "@vueuse/core";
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

export function useConversationScroll(
  scroller: MaybeRefOrGetter<HTMLDivElement | null>,
  props: ConversationScrollOptions,
  events: { loadOlder: () => void; remember: (key: string, top: number) => void },
) {
  const atTail = shallowRef(true);
  let lastScrollTop = 0;
  let olderScrollHeight: number | undefined;
  let olderScrollTop = 0;
  let restorePending = true;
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

  function updateScrollPosition() {
    const element = toValue(scroller);
    if (!element) return;
    const distanceToBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
    if (distanceToBottom < 48) {
      atTail.value = true;
    } else if (element.scrollTop < lastScrollTop) {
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

  function restoreScrollPosition() {
    const element = toValue(scroller);
    if (!element) return;
    if (props.savedScrollTop === undefined) scrollToTail();
    else {
      element.scrollTop = props.savedScrollTop;
      lastScrollTop = element.scrollTop;
      atTail.value = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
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
      if (olderScrollHeight !== undefined || restorePending || !atTail.value) return;
      tailScroll.resume();
    },
    { flush: "post" },
  );
  watch(
    () => [props.rows.length, props.live] as const,
    async ([count, live], previous) => {
      if (olderScrollHeight !== undefined) {
        const previousHeight = olderScrollHeight;
        olderScrollHeight = undefined;
        await nextTick();
        const element = toValue(scroller);
        if (element) element.scrollTop = olderScrollTop + element.scrollHeight - previousHeight;
        return;
      }
      if (restorePending && count) {
        await nextTick();
        restoreScrollPosition();
        return;
      }
      const startedNewTurn = live !== undefined && previous !== undefined && count > previous[0];
      if (!atTail.value && !startedNewTurn) return;
      if (startedNewTurn) {
        await nextTick();
        scrollToTail();
      } else {
        tailScroll.resume();
      }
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
      const element = toValue(scroller);
      if (previousKey !== undefined && element) events.remember(previousKey, element.scrollTop);
      restorePending = true;
      await nextTick();
      if (props.rows.length) restoreScrollPosition();
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    const element = toValue(scroller);
    if (element) events.remember(props.scrollKey, element.scrollTop);
  });

  return { atTail, rows, totalSize, measureElement, updateScrollPosition, scrollToTail, loadOlder };
}
