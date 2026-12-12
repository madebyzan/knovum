import { useEventListener } from "@vueuse/core";
import { shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

export type CanvasImageLoadState = "idle" | "loading" | "ready" | "failed";

export function useCanvasImageSource(
  source: MaybeRefOrGetter<string | undefined>,
  callbacks: { onReady: (image: HTMLImageElement) => void; onReset: () => void },
) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  const naturalSize = shallowRef({ width: 0, height: 0 });
  const loadState = shallowRef<CanvasImageLoadState>("idle");

  function loaded() {
    if (!toValue(source)) return;
    naturalSize.value = { width: image.naturalWidth, height: image.naturalHeight };
    loadState.value = "ready";
    callbacks.onReady(image);
  }
  function failed() {
    if (!toValue(source)) return;
    loadState.value = "failed";
  }

  useEventListener(image, "load", loaded);
  useEventListener(image, "error", failed);
  watch(
    () => toValue(source),
    (value) => {
      naturalSize.value = { width: 0, height: 0 };
      loadState.value = value ? "loading" : "idle";
      callbacks.onReset();
      if (value) image.src = value;
      else image.removeAttribute("src");
    },
    { immediate: true },
  );

  return { image, naturalSize, loadState };
}
