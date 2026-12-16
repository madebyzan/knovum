import { shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";

import type { CanvasImageLoadState } from "../../../host/presentation/nodes/use-canvas-image-source";

interface CanvasImageElementOptions {
  source: MaybeRefOrGetter<string | undefined>;
  enabled: MaybeRefOrGetter<boolean>;
  imgElement: Ref<HTMLImageElement | null>;
  onLoaded(naturalWidth: number, naturalHeight: number): void;
  onCleared(): void;
}

/**
 * Drives off-main-thread HTML `<img>` element decoding for identity-edited canvas images.
 *
 * Uncached or evicted bitmaps start in `"loading"` on Frame 0 so the systemic shimmer overlay
 * covers the card immediately and cross-fades in once when async decoding completes; images
 * already resident in WebKit's live decoded cache (`complete && naturalWidth > 0`) reveal at once.
 */
export function useCanvasImageElement(options: CanvasImageElementOptions) {
  const initialSource = toValue(options.source);
  const loadState = shallowRef<CanvasImageLoadState>(initialSource ? "loading" : "idle");
  const naturalSize = shallowRef({ width: 0, height: 0 });
  const instantReveal = shallowRef(false);

  function syncLoaded(element: HTMLImageElement, { immediate = false }: { immediate?: boolean } = {}) {
    if (element.naturalWidth <= 0 || element.naturalHeight <= 0) {
      loadState.value = "failed";
      return;
    }
    if (immediate) instantReveal.value = true;
    naturalSize.value = { width: element.naturalWidth, height: element.naturalHeight };
    loadState.value = "ready";
    options.onLoaded(element.naturalWidth, element.naturalHeight);
  }

  function handleLoad(event: Event) {
    const target = event.target;
    if (target instanceof HTMLImageElement) syncLoaded(target);
  }

  function handleError() {
    naturalSize.value = { width: 0, height: 0 };
    loadState.value = "failed";
  }

  watch(
    [() => toValue(options.source), () => toValue(options.enabled)],
    ([nextSource, active]) => {
      if (!active) return;
      naturalSize.value = { width: 0, height: 0 };
      instantReveal.value = false;
      if (!nextSource) {
        loadState.value = "idle";
        options.onCleared();
        return;
      }
      loadState.value = "loading";
    },
    { flush: "sync", immediate: true },
  );

  watch(
    [() => toValue(options.source), () => toValue(options.enabled), options.imgElement],
    ([nextSource, active, element]) => {
      if (!active || !nextSource || !element) return;
      if (element.complete && element.naturalWidth > 0) syncLoaded(element, { immediate: true });
    },
    { flush: "post", immediate: true },
  );

  return {
    handleError,
    handleLoad,
    instantReveal,
    loadState,
    naturalSize,
  };
}
