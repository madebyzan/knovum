import { useEventListener } from "@vueuse/core";
import { computed, shallowRef, watch, type ComputedRef, type Ref } from "vue";

import { usePointerDrag, type ViewportPoint } from "../../../../shared/ui/use-pointer-drag";

const SLOT_HIT_PADDING_PX = 8;

interface SortableDragOptions<T> {
  readonly items: ComputedRef<readonly T[]>;
  readonly getKey: (item: T) => string;
  readonly containerRef: Ref<HTMLElement | null>;
  readonly itemSelector: string;
  readonly axis?: "both" | "vertical";
  readonly ghostScale?: number;
  readonly ghostHeight?: "match" | "auto";
  readonly onCommitReorder: (fromIndex: number, toIndex: number, fromKey: string, toKey: string) => void;
}

function findScrollContainer(el: HTMLElement): HTMLElement | null {
  let cursor = el.parentElement;
  while (cursor) {
    const style = globalThis.getComputedStyle(cursor);
    if (/(?:auto|scroll)/u.test(`${style.overflowY} ${style.overflowX}`)) return cursor;
    cursor = cursor.parentElement;
  }
  return null;
}

/**
 * Shared pointer-driven sortable controller with static slot-rect snapshotting (zero FLIP
 * oscillation), scroll-delta compensation, and floating lifted ghost geometry.
 */
export function useSortableDrag<T>(options: SortableDragOptions<T>) {
  const axis = options.axis ?? "both";
  const ghostScale = options.ghostScale ?? 1.05;
  const ghostHeight = options.ghostHeight ?? "match";
  let slotRects: DOMRect[] = [];
  let grabOffset = { x: 24, y: 24, width: 64, height: 64 };
  let scrollEl: HTMLElement | null = null;
  let initialScroll = { top: 0, left: 0 };
  const hoverIndex = shallowRef<number | null>(null);

  function resetState() {
    hoverIndex.value = null;
    slotRects = [];
    scrollEl = null;
  }

  function resolveVerticalSlot(y: number): number | undefined {
    if (slotRects.length === 0) return undefined;
    const first = slotRects[0]!;
    const last = slotRects[slotRects.length - 1]!;
    if (y < first.top - SLOT_HIT_PADDING_PX || y > last.bottom + SLOT_HIT_PADDING_PX) return undefined;
    for (let i = 0; i < slotRects.length; i += 1) {
      const mid = slotRects[i]!.top + slotRects[i]!.height / 2;
      if (y < mid) return i;
    }
    return slotRects.length - 1;
  }

  function resolveSlotIndex(point: ViewportPoint): number | undefined {
    const dx = scrollEl ? scrollEl.scrollLeft - initialScroll.left : 0;
    const dy = scrollEl ? scrollEl.scrollTop - initialScroll.top : 0;
    const x = point.x + dx;
    const y = point.y + dy;
    if (axis === "vertical") return resolveVerticalSlot(y);

    let bestIdx: number | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < slotRects.length; i += 1) {
      const r = slotRects[i]!;
      const inY = y >= r.top - SLOT_HIT_PADDING_PX && y <= r.bottom + SLOT_HIT_PADDING_PX;
      const inX = x >= r.left - SLOT_HIT_PADDING_PX && x <= r.right + SLOT_HIT_PADDING_PX;
      if (!inY || !inX) continue;
      const dist = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  const pointer = usePointerDrag<string, number>({
    targetAt(point) {
      const idx = resolveSlotIndex(point);
      if (idx !== undefined) hoverIndex.value = idx;
      return idx ?? hoverIndex.value ?? undefined;
    },
    drop(fromKey, targetIdx) {
      const list = options.items.value;
      const fromIndex = list.findIndex((item) => options.getKey(item) === fromKey);
      const targetItem = list[targetIdx];
      resetState();
      if (fromIndex >= 0 && targetItem && fromIndex !== targetIdx) {
        options.onCommitReorder(fromIndex, targetIdx, fromKey, options.getKey(targetItem));
      }
    },
    tap: resetState,
  });

  watch(pointer.drag, (active) => {
    if (!active) resetState();
  });
  useEventListener(globalThis, "resize", () => {
    if (slotRects.length > 0 && !pointer.drag.value) resetState();
  });

  const activeKey = computed(() => pointer.drag.value?.item ?? null);
  const activeItem = computed(() => {
    const key = activeKey.value;
    return key ? (options.items.value.find((item) => options.getKey(item) === key) ?? null) : null;
  });

  const orderedItems = computed(() => {
    const key = activeKey.value;
    const list = options.items.value;
    if (!key || hoverIndex.value === null) return list;
    const fromIdx = list.findIndex((item) => options.getKey(item) === key);
    const toIdx = Math.min(Math.max(hoverIndex.value, 0), list.length - 1);
    if (fromIdx < 0 || fromIdx === toIdx) return list;
    const next = [...list];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved!);
    return next;
  });

  const ghostStyle = computed(() => {
    const active = pointer.drag.value;
    if (!active) return undefined;
    const yOffset = ghostHeight === "auto" ? Math.min(grabOffset.y, 20) : grabOffset.y;
    return {
      width: `${grabOffset.width}px`,
      ...(ghostHeight === "match" ? { height: `${grabOffset.height}px` } : {}),
      transform: `translate3d(${active.x - grabOffset.x}px, ${active.y - yOffset}px, 0) scale(${ghostScale})`,
    };
  });

  function start(event: MouseEvent, key: string, index: number) {
    const root = options.containerRef.value;
    if (event.button !== 0 || options.items.value.length < 2 || !root) return;
    slotRects = [...root.querySelectorAll<HTMLElement>(options.itemSelector)].map((el) =>
      el.getBoundingClientRect(),
    );
    scrollEl = findScrollContainer(root);
    initialScroll = scrollEl ? { top: scrollEl.scrollTop, left: scrollEl.scrollLeft } : { top: 0, left: 0 };
    const slotRect = slotRects[index];
    if (slotRect) {
      grabOffset = {
        x: event.clientX - slotRect.left,
        y: event.clientY - slotRect.top,
        width: slotRect.width,
        height: slotRect.height,
      };
    }
    hoverIndex.value = index;
    pointer.start(event, key);
  }

  return { activeKey, activeItem, hoverIndex, orderedItems, ghostStyle, start };
}
