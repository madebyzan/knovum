import { useRafFn } from "@vueuse/core";
import { onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasCamera } from "../viewport/canvas-camera";
import { admitVisibleIds, CONTENT_MOUNT_BUDGET } from "./visibility-admission";

/**
 * Publishes the node content that may mount, freezing DOM mount churn while the camera moves.
 *
 * While panning or zooming, newly revealed cards render seamlessly on the Konva overview layer so
 * zero Vue/DOM subtrees mount or unmount mid-gesture. Once the camera settles, newly visible cards
 * upgrade smoothly in frame-budgeted chunks (or immediately when no camera gesture occurred, such
 * as opening a space or editing the scene).
 */
export function useContentAdmission(camera: CanvasCamera, target: MaybeRefOrGetter<ReadonlySet<string>>) {
  const admitted = shallowRef<ReadonlySet<string>>(toValue(target));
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

  watch(
    () => toValue(target),
    (currentTarget) => {
      if (moving) return;
      if (drainRaf.isActive.value) return;
      void admit(currentTarget.size);
    },
  );
  const stopFrames = camera.observeFrames(() => {
    moving = true;
    drainRaf.pause();
  });
  const stopSettled = camera.observeSettled(() => {
    moving = false;
    if (admit(CONTENT_MOUNT_BUDGET)) drainRaf.resume();
    else drainRaf.pause();
  });
  onScopeDispose(() => {
    drainRaf.pause();
    stopFrames();
    stopSettled();
  });
  return admitted;
}
