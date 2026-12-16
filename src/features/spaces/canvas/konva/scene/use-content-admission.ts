import { useRafFn, useTimeoutFn } from "@vueuse/core";
import { onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasCamera } from "../viewport/canvas-camera";
import { admitVisibleIds, CONTENT_MOUNT_BUDGET } from "./visibility-admission";

/**
 * Brief grace period after a pan/zoom settles before upgrading overview placeholders into DOM cards.
 * Two frames absorb rapid wheel ticks without delaying card appearance once a drag actually stops.
 */
export const CONTENT_SETTLE_ADMISSION_DELAY_MS = 32;

interface ContentAdmissionOptions {
  /** Hydrates dense initial scenes (> CONTENT_MOUNT_BUDGET) across frames instead of blocking frame 1. */
  progressiveInitial?: boolean;
}

/**
 * Publishes the node content that may mount, freezing DOM mount churn while the camera moves.
 *
 * While panning or zooming, newly revealed cards render seamlessly on the Konva overview layer so
 * zero Vue/DOM subtrees mount or unmount mid-gesture. Once the camera rests past
 * `CONTENT_SETTLE_ADMISSION_DELAY_MS`, newly visible cards upgrade smoothly in frame-budgeted
 * chunks. On Space switches (`camera.observeReset`), Frame 0 admits 0 DOM cards so clicking ANY
 * Space tab paints immediately regardless of card count, and Frame 1+ hydrates center-out.
 */
export function useContentAdmission(
  camera: CanvasCamera,
  target: MaybeRefOrGetter<ReadonlySet<string>>,
  options: ContentAdmissionOptions = {},
) {
  const initialTarget = toValue(target);
  const initialOutcome = options.progressiveInitial
    ? admitVisibleIds(new Set(), initialTarget, CONTENT_MOUNT_BUDGET)
    : undefined;
  const admitted = shallowRef<ReadonlySet<string>>(
    options.progressiveInitial ? (initialOutcome?.ids ?? new Set()) : initialTarget,
  );
  let moving = false;

  function admit(budget: number) {
    const next = admitVisibleIds(admitted.value, toValue(target), budget);
    if (next) admitted.value = next.ids;
    return next?.pending ?? false;
  }

  const drainRaf = useRafFn(
    () => {
      if (moving || !admit(CONTENT_MOUNT_BUDGET)) drainRaf.pause();
    },
    { immediate: false },
  );

  if (initialOutcome?.pending) drainRaf.resume();

  const settleDelay = useTimeoutFn(
    () => {
      if (moving) return;
      if (admit(CONTENT_MOUNT_BUDGET)) drainRaf.resume();
      else drainRaf.pause();
    },
    CONTENT_SETTLE_ADMISSION_DELAY_MS,
    { immediate: false },
  );

  function resetAdmission() {
    moving = false;
    settleDelay.stop();
    drainRaf.pause();
    const currentTarget = toValue(target);
    // Defer all incoming Space DOM mounts past Frame 0 so clicking a 100-card Markdown Space
    // paints the tab switch at the exact same <4ms latency as an empty or image-only Space.
    if (options.progressiveInitial) {
      admitted.value = new Set();
      if (currentTarget.size > 0) drainRaf.resume();
      return;
    }
    admitted.value = new Set(currentTarget);
  }

  watch(
    () => toValue(target),
    (currentTarget) => {
      if (moving || settleDelay.isPending.value || drainRaf.isActive.value) return;
      if (options.progressiveInitial && currentTarget.size - admitted.value.size > CONTENT_MOUNT_BUDGET) {
        if (admit(CONTENT_MOUNT_BUDGET)) drainRaf.resume();
        return;
      }
      void admit(currentTarget.size);
    },
  );
  const stopFrames = camera.observeFrames(() => {
    moving = true;
    settleDelay.stop();
    drainRaf.pause();
  });
  const stopSettled = camera.observeSettled(() => {
    moving = false;
    settleDelay.start();
  });
  const stopReset = camera.observeReset(resetAdmission);
  onScopeDispose(() => {
    settleDelay.stop();
    drainRaf.pause();
    stopFrames();
    stopSettled();
    stopReset();
  });
  return admitted;
}
