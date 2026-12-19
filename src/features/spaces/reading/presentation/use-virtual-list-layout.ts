import { useVirtualizer } from "@tanstack/vue-virtual";
import { computed, nextTick, toValue, watch, type MaybeRefOrGetter } from "vue";

interface VirtualListLayoutOptions {
  count: MaybeRefOrGetter<number>;
  scroller: MaybeRefOrGetter<HTMLElement | null>;
  estimateSize: () => number;
  getItemKey: (index: number) => string | number;
  overscan: number;
  gapPx: number;
  remeasureKey?: MaybeRefOrGetter<unknown>;
}

/**
 * Shared TanStack Virtual layout controller for continuous reader surfaces.
 *
 * Forwards both mounted elements and `null` unmount ref callbacks to `virtualizer.measureElement`
 * so scrolled-out items are unobserved and evicted from TanStack's element cache without leaks.
 */
export function useVirtualListLayout(options: VirtualListLayoutOptions) {
  const virtualizer = useVirtualizer(
    computed(() => ({
      count: toValue(options.count),
      getScrollElement: () => toValue(options.scroller),
      estimateSize: options.estimateSize,
      getItemKey: options.getItemKey,
      overscan: options.overscan,
      gap: options.gapPx,
    })),
  );

  const virtualItems = computed(() => virtualizer.value.getVirtualItems());
  const paddingTop = computed(() => virtualItems.value[0]?.start ?? 0);
  const paddingBottom = computed(() => {
    const items = virtualItems.value;
    if (!items.length) return 0;
    return Math.max(0, virtualizer.value.getTotalSize() - items[items.length - 1]!.end);
  });

  const firstVisibleIndex = computed(() => {
    const items = virtualItems.value;
    if (!items.length) return 0;
    const scrollOffset = virtualizer.value.scrollOffset ?? 0;
    const visible = items.find((item) => item.end > scrollOffset);
    return visible?.index ?? items[0]!.index;
  });

  function measureElement(el: unknown) {
    virtualizer.value.measureElement(el instanceof HTMLElement ? el : null);
  }

  function scrollToIndex(
    index: number,
    align: "start" | "center" = "center",
    behavior: "auto" | "smooth" = "smooth",
  ) {
    const total = toValue(options.count);
    if (index < 0 || index >= total) return;
    virtualizer.value.scrollToIndex(index, { align, behavior });
  }

  if (options.remeasureKey) {
    watch(
      () => toValue(options.remeasureKey),
      () => {
        void nextTick(() => virtualizer.value.measure());
      },
    );
  }

  return {
    firstVisibleIndex,
    measureElement,
    paddingBottom,
    paddingTop,
    scrollToIndex,
    virtualItems,
    virtualizer,
  };
}
