import { useResizeObserver } from "@vueuse/core";
import { computed, nextTick, onMounted, shallowRef, type CSSProperties, type Ref } from "vue";

export interface HorizontalEdgeFadeOptions {
  /** Width of the edge fade gradient in pixels. Defaults to 24px. */
  fadePx?: number;
  /** Minimum pixel overflow required before applying an edge fade. Defaults to 2px. */
  thresholdPx?: number;
}

/**
 * Single canonical horizontal scroll-edge fade mask for all tab strips and toolbars.
 * Eliminates hard character clipping at overflow edges without duplicating scoped CSS masks.
 */
export function useHorizontalEdgeFade(
  container: Ref<HTMLElement | null>,
  options: HorizontalEdgeFadeOptions = {},
) {
  const fadePx = options.fadePx ?? 24;
  const thresholdPx = options.thresholdPx ?? 2;
  const canScrollLeft = shallowRef(false);
  const canScrollRight = shallowRef(false);

  function sync() {
    const el = container.value;
    if (!el) {
      canScrollLeft.value = false;
      canScrollRight.value = false;
      return;
    }
    canScrollLeft.value = el.scrollLeft > thresholdPx;
    canScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - thresholdPx;
  }

  useResizeObserver(container, sync);

  onMounted(() => {
    void nextTick(sync);
  });

  const maskStyle = computed<CSSProperties | undefined>(() => {
    const left = canScrollLeft.value;
    const right = canScrollRight.value;
    if (!left && !right) return undefined;
    const gradient =
      left && right
        ? `linear-gradient(to right, transparent 0, black ${fadePx}px, black calc(100% - ${fadePx}px), transparent 100%)`
        : left
          ? `linear-gradient(to right, transparent 0, black ${fadePx}px, black 100%)`
          : `linear-gradient(to right, black 0, black calc(100% - ${fadePx}px), transparent 100%)`;
    return {
      maskImage: gradient,
      WebkitMaskImage: gradient,
    };
  });

  return {
    canScrollLeft,
    canScrollRight,
    maskStyle,
    sync,
  };
}
