import { useEventListener } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { computed, nextTick, shallowRef, toValue, watch, type ComputedRef, type MaybeRefOrGetter } from "vue";

interface SuggestionMenuRect {
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
}

interface SuggestionMenuOptions {
  readonly listRef: MaybeRefOrGetter<HTMLElement | null>;
  readonly open: () => boolean;
  readonly itemCount: () => number;
  readonly selectedIndex: () => number;
  readonly rect: () => SuggestionMenuRect | null;
  readonly refreshPosition: () => void;
  readonly onSelectIndex: (index: number) => void;
  readonly widthPx: number;
  readonly maxHeightPx: number;
  readonly fallbackHeightPx: number;
  readonly indexAttribute: string;
}

interface SuggestionMenuBindings {
  readonly positionStyle: ComputedRef<{ left: string; top: string } | undefined>;
  readonly handleItemPointerMove: (event: PointerEvent, index: number) => void;
}

const VIEWPORT_PADDING = 12;
const SCROLL_BUFFER_PX = 6;
const POINTER_UNLOCK_PX = 2;

function scrollOptionIntoView(list: HTMLElement, item: HTMLElement, index: number) {
  if (index === 0) {
    list.scrollTop = 0;
    return;
  }
  const listRect = list.getBoundingClientRect();
  const itemRect = item.getBoundingClientRect();
  if (itemRect.top < listRect.top + SCROLL_BUFFER_PX) {
    list.scrollTop += itemRect.top - listRect.top - SCROLL_BUFFER_PX;
  } else if (itemRect.bottom > listRect.bottom - SCROLL_BUFFER_PX) {
    list.scrollTop += itemRect.bottom - listRect.bottom + SCROLL_BUFFER_PX;
  }
}

/**
 * Shared viewport clamping, scroll/resize tracking, keyboard-safe pointer hover, and
 * container-only scroll-into-view behavior for TipTap suggestion popups.
 */
export function useSuggestionMenuPosition(options: SuggestionMenuOptions): SuggestionMenuBindings {
  const measuredHeight = shallowRef(options.fallbackHeightPx);
  let pointerLocked = true;
  let pointerAnchorX = Number.NaN;
  let pointerAnchorY = Number.NaN;
  let selectingFromPointer = false;

  const positionStyle = computed(() => {
    const rect = options.rect();
    if (!rect) return undefined;
    const maxLeft = Math.max(VIEWPORT_PADDING, globalThis.innerWidth - options.widthPx - VIEWPORT_PADDING);
    const left = clamp(rect.left, VIEWPORT_PADDING, maxLeft);
    const height = Math.min(measuredHeight.value, options.maxHeightPx);
    const fitsBelow = rect.bottom + 8 + height <= globalThis.innerHeight - VIEWPORT_PADDING;
    const top = fitsBelow ? rect.bottom + 8 : Math.max(VIEWPORT_PADDING, rect.top - height - 8);
    return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` };
  });

  function lockPointerHover() {
    pointerLocked = true;
    pointerAnchorX = Number.NaN;
    pointerAnchorY = Number.NaN;
  }

  function handleItemPointerMove(event: PointerEvent, index: number) {
    if (pointerLocked) {
      if (Number.isNaN(pointerAnchorX)) {
        pointerAnchorX = event.clientX;
        pointerAnchorY = event.clientY;
        return;
      }
      if (Math.hypot(event.clientX - pointerAnchorX, event.clientY - pointerAnchorY) < POINTER_UNLOCK_PX) {
        return;
      }
      pointerLocked = false;
    }
    if (options.selectedIndex() === index) return;
    selectingFromPointer = true;
    options.onSelectIndex(index);
  }

  function handleViewportScroll(event: Event) {
    const list = toValue(options.listRef);
    if (list && (event.target === list || (event.target instanceof Node && list.contains(event.target)))) {
      return;
    }
    options.refreshPosition();
  }

  const viewportTarget = () => (options.open() ? globalThis : null);
  useEventListener(viewportTarget, "scroll", handleViewportScroll, { capture: true, passive: true });
  useEventListener(viewportTarget, "resize", options.refreshPosition, { passive: true });

  watch(
    [options.open, options.itemCount],
    async ([isOpen]) => {
      if (!isOpen) return;
      lockPointerHover();
      await nextTick();
      const list = toValue(options.listRef);
      if (list) {
        measuredHeight.value = list.offsetHeight || options.fallbackHeightPx;
      }
    },
    { immediate: true },
  );

  watch(options.selectedIndex, async (index) => {
    if (!options.open()) return;
    if (selectingFromPointer) {
      selectingFromPointer = false;
      return;
    }
    lockPointerHover();
    await nextTick();
    const list = toValue(options.listRef);
    const item = list?.querySelector<HTMLElement>(`[${options.indexAttribute}="${index}"]`);
    if (list && item) scrollOptionIntoView(list, item, index);
  });

  return { positionStyle, handleItemPointerMove };
}
