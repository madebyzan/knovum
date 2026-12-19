import { shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";

import type { CanvasImageLoadState } from "../../../canvas/host/presentation/nodes/use-canvas-image-source";

interface CanvasImageElementOptions {
  source: MaybeRefOrGetter<string | undefined>;
  revision?: MaybeRefOrGetter<string | undefined>;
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
 * Same-revision preview <-> full asset upgrades keep the painted image visible without flashing
 * back to `"loading"`.
 */
export function useCanvasImageElement(options: CanvasImageElementOptions) {
  const initialSource = toValue(options.source);
  const loadState = shallowRef<CanvasImageLoadState>(initialSource ? "loading" : "idle");
  const naturalSize = shallowRef({ width: 0, height: 0 });
  const instantReveal = shallowRef(false);
  let loadedRevision: string | undefined;

  function syncLoaded(element: HTMLImageElement, { immediate = false }: { immediate?: boolean } = {}) {
    if (element.naturalWidth <= 0 || element.naturalHeight <= 0) {
      loadState.value = "failed";
      return;
    }
    if (immediate) instantReveal.value = true;
    naturalSize.value = { width: element.naturalWidth, height: element.naturalHeight };
    loadState.value = "ready";
    loadedRevision = options.revision ? toValue(options.revision) : undefined;
    options.onLoaded(element.naturalWidth, element.naturalHeight);
  }

  function handleLoad(event: Event) {
    const target = event.target;
    if (target instanceof HTMLImageElement) syncLoaded(target);
  }

  function handleError() {
    naturalSize.value = { width: 0, height: 0 };
    loadedRevision = undefined;
    loadState.value = "failed";
  }

  watch(
    [
      () => toValue(options.source),
      () => (options.revision ? toValue(options.revision) : undefined),
      () => toValue(options.enabled),
    ],
    ([nextSource, nextRevision, active]) => {
      if (!active) return;
      if (!nextSource) {
        naturalSize.value = { width: 0, height: 0 };
        instantReveal.value = false;
        loadedRevision = undefined;
        loadState.value = "idle";
        options.onCleared();
        return;
      }
      const sameRevisionUpgrade =
        loadState.value === "ready" &&
        nextRevision !== undefined &&
        loadedRevision !== undefined &&
        nextRevision === loadedRevision;
      if (sameRevisionUpgrade) {
        instantReveal.value = true;
        return;
      }
      naturalSize.value = { width: 0, height: 0 };
      instantReveal.value = false;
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
