import { useResizeObserver } from "@vueuse/core";
import { computed, inject, nextTick, onMounted, shallowRef, watch, type CSSProperties, type Ref } from "vue";

import { workspaceLayoutMotionKey } from "../contracts/workspace-layout-motion";

interface HorizontalEdgeFadeOptions {
  /** Width of the edge fade gradient in pixels. Defaults to 24px. */
  fadePx?: number;
  /** Minimum pixel overflow required before applying an edge fade. Defaults to 2px. */
  thresholdPx?: number;
}

/**
 * Single canonical horizontal scroll-edge fade mask for all tab strips and toolbars.
 * Defers ResizeObserver layout reads while shell sidebars are animating so WKWebView
 * never forces synchronous layout or WebkitMaskImage repaints mid-slide.
 */
export function useHorizontalEdgeFade(
  container: Ref<HTMLElement | null>,
  options: HorizontalEdgeFadeOptions = {},
) {
  const fadePx = options.fadePx ?? 24;
  const thresholdPx = options.thresholdPx ?? 2;
  const layoutAnimating = inject(workspaceLayoutMotionKey, undefined);
  const canScrollLeft = shallowRef(false);
  const canScrollRight = shallowRef(false);
  let pendingSync = false;

  function sync() {
    if (layoutAnimating?.value) {
      pendingSync = true;
      return;
    }
    pendingSync = false;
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

  if (layoutAnimating) {
    watch(layoutAnimating, (animating) => {
      if (!animating && pendingSync) sync();
    });
  }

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
