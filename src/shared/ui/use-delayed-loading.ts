import { useTimeoutFn } from "@vueuse/core";
import { readonly, shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";

export interface DelayedLoadingOptions {
  /** Milliseconds to wait before revealing a loading indicator (avoids sub-frame flashes on fast local I/O). */
  delayMs?: number;
  /** Minimum milliseconds to keep the indicator visible once revealed (avoids single-frame flicker). */
  minVisibleMs?: number;
}

const DEFAULT_DELAY_MS = 150;

/**
 * Delays showing a loading indicator until work actually takes noticeable time, keeping local desktop
 * reads instant and quiet while still surfacing feedback cleanly for slower operations.
 */
export function useDelayedLoading(
  active: MaybeRefOrGetter<boolean>,
  options: DelayedLoadingOptions = {},
): Readonly<Ref<boolean>> {
  const delayMs = options.delayMs ?? DEFAULT_DELAY_MS;
  const minVisibleMs = options.minVisibleMs ?? 0;

  const visible = shallowRef(false);
  const holdDelayMs = shallowRef(minVisibleMs);
  let shownAt = 0;

  const revealTimer = useTimeoutFn(
    () => {
      if (!toValue(active)) return;
      visible.value = true;
      shownAt = Date.now();
    },
    delayMs,
    { immediate: false },
  );

  const holdTimer = useTimeoutFn(
    () => {
      if (!toValue(active)) visible.value = false;
    },
    holdDelayMs,
    { immediate: false },
  );

  watch(
    () => toValue(active),
    (isLoading) => {
      revealTimer.stop();
      holdTimer.stop();
      if (isLoading) {
        if (visible.value) return;
        if (delayMs <= 0) {
          visible.value = true;
          shownAt = Date.now();
        } else {
          revealTimer.start();
        }
        return;
      }
      if (!visible.value) return;
      const remaining = minVisibleMs > 0 ? minVisibleMs - (Date.now() - shownAt) : 0;
      if (remaining > 0) {
        holdDelayMs.value = remaining;
        holdTimer.start();
      } else {
        visible.value = false;
      }
    },
    { immediate: true },
  );

  return readonly(visible);
}
