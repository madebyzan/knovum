import { observeElementRect, useVirtualizer, type Rect, type Virtualizer } from "@tanstack/vue-virtual";
import { computed, toValue, watch, type ComponentPublicInstance, type MaybeRefOrGetter } from "vue";

import type { SpaceTranscriptSegment } from "../../model/media/transcript";

function observeNonEmptyElementRect(
  instance: Virtualizer<HTMLDivElement, Element>,
  cb: (rect: Rect) => void,
) {
  return observeElementRect(instance, (rect) => {
    if (rect.height > 0) cb(rect);
  });
}

export function useTranscriptVirtualizer(
  scroller: MaybeRefOrGetter<HTMLDivElement | null>,
  segments: MaybeRefOrGetter<readonly SpaceTranscriptSegment[]>,
) {
  const virtualizer = useVirtualizer<HTMLDivElement, Element>(
    computed(() => {
      const items = toValue(segments);
      return {
        count: items.length,
        getScrollElement: () => toValue(scroller),
        getItemKey: (index: number) => items[index]?.id ?? index,
        estimateSize: () => 52,
        overscan: 8,
        initialRect: { width: 600, height: 800 },
        observeElementRect: observeNonEmptyElementRect,
      };
    }),
  );
  const rows = computed(() => virtualizer.value.getVirtualItems());
  const totalSize = computed(() => virtualizer.value.getTotalSize());
  const paddingTop = computed(() => rows.value[0]?.start ?? 0);
  const paddingBottom = computed(() => {
    const last = rows.value.at(-1);
    return last ? Math.max(0, totalSize.value - last.end) : 0;
  });

  function syncScrollOffset() {
    const element = toValue(scroller);
    const instance = virtualizer.value;
    if (!element) {
      if (instance.scrollOffset) instance.scrollOffset = 0;
      return;
    }
    if (element.scrollTop === 0 && instance.scrollOffset) {
      instance.scrollOffset = 0;
    }
  }

  function resetScroll() {
    const element = toValue(scroller);
    if (element) element.scrollTop = 0;
    const instance = virtualizer.value;
    instance.scrollOffset = 0;
    instance.measure();
  }

  function refreshLayout() {
    syncScrollOffset();
    virtualizer.value.measure();
  }

  watch(
    [() => toValue(segments), () => toValue(scroller)],
    () => {
      syncScrollOffset();
      virtualizer.value.measure();
    },
    { flush: "post" },
  );

  function measureElement(element: Element | ComponentPublicInstance | null) {
    const row = element instanceof Element ? element : (element?.$el ?? null);
    if (row instanceof HTMLElement && row.offsetHeight === 0) return;
    virtualizer.value.measureElement(row instanceof Element ? row : null);
  }

  function scrollToSegment(startMs: number, block: ScrollLogicalPosition) {
    const index = toValue(segments).findIndex((segment) => segment.startMs === startMs);
    if (index < 0) return;
    virtualizer.value.scrollToIndex(index, {
      align: block === "center" ? "center" : "start",
      behavior: "smooth",
    });
  }

  return {
    rows,
    totalSize,
    paddingTop,
    paddingBottom,
    measureElement,
    scrollToSegment,
    resetScroll,
    refreshLayout,
  };
}
