import { useEventListener } from "@vueuse/core";
import { clamp } from "es-toolkit";
import {
  computed,
  nextTick,
  shallowRef,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
} from "vue";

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
  readonly width: number;
  readonly maxHeight: number;
  readonly fallbackHeight: number;
  readonly indexAttribute: string;
}

const VIEWPORT_PADDING = 12;

/**
 * Shared viewport clamping, scroll/resize tracking, and active-row scroll-into-view behavior for
 * TipTap suggestion popups (`SpaceTiptapSlashMenu` and `SpaceTiptapWikiLinkMenu`).
 */
export function useSuggestionMenuPosition(
  options: SuggestionMenuOptions,
): ComputedRef<{ left: string; top: string } | undefined> {
  const measuredHeight = shallowRef(options.fallbackHeight);

  const positionStyle = computed(() => {
    const rect = options.rect();
    if (!rect) return undefined;
    const maxLeft = Math.max(VIEWPORT_PADDING, globalThis.innerWidth - options.width - VIEWPORT_PADDING);
    const left = clamp(rect.left, VIEWPORT_PADDING, maxLeft);
    const height = Math.min(measuredHeight.value, options.maxHeight);
    const fitsBelow = rect.bottom + 8 + height <= globalThis.innerHeight - VIEWPORT_PADDING;
    const top = fitsBelow ? rect.bottom + 8 : Math.max(VIEWPORT_PADDING, rect.top - height - 8);
    return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` };
  });

  const viewportTarget = () => (options.open() ? globalThis : null);
  useEventListener(viewportTarget, "scroll", options.refreshPosition, { capture: true, passive: true });
  useEventListener(viewportTarget, "resize", options.refreshPosition, { passive: true });

  watch(
    [options.open, options.itemCount],
    async ([isOpen]) => {
      if (!isOpen) return;
      await nextTick();
      const list = toValue(options.listRef);
      if (list) {
        measuredHeight.value = list.offsetHeight || options.fallbackHeight;
      }
    },
    { immediate: true },
  );

  watch(options.selectedIndex, async (index) => {
    if (!options.open()) return;
    await nextTick();
    toValue(options.listRef)
      ?.querySelector<HTMLElement>(`[${options.indexAttribute}="${index}"]`)
      ?.scrollIntoView({ block: "nearest" });
  });

  return positionStyle;
}
