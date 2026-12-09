import { useRafFn } from "@vueuse/core";
import { onScopeDispose, shallowRef, watch, type Ref } from "vue";

import type { CanvasCamera } from "../viewport/canvas-camera";
import { admitVisibleIds, CONTENT_MOUNT_BUDGET } from "./visibility-admission";

/**
 * Publishes the node content that may mount, draining the culling target under a frame budget.
 *
 * Geometry follows culling immediately; content does not. While the camera moves, the frame already pays
 * for the pan, so revealed cards mount a few per frame and the lead overscan covers the rest. Once the
 * camera settles the frame is free again and the remaining target is admitted at once, which is also why
 * opening a space or editing the scene mounts its content without a stagger.
 */
export function useContentAdmission(camera: CanvasCamera, target: Readonly<Ref<ReadonlySet<string>>>) {
  const admitted = shallowRef<ReadonlySet<string>>(target.value);
  let moving = false;

  function admit(budget: number) {
    const next = admitVisibleIds(admitted.value, target.value, budget);
    if (next) admitted.value = next.ids;
    return next?.pending ?? false;
  }

  const drainRaf = useRafFn(
    () => {
      if (!admit(CONTENT_MOUNT_BUDGET)) drainRaf.pause();
    },
    { immediate: false },
  );

  watch(target, () => (moving ? drainRaf.resume() : void admit(target.value.size)));
  const stopFrames = camera.observeFrames(() => {
    moving = true;
    drainRaf.resume();
  });
  const stopSettled = camera.observeSettled(() => {
    moving = false;
    drainRaf.pause();
    admit(target.value.size);
  });
  onScopeDispose(() => {
    stopFrames();
    stopSettled();
  });
  return admitted;
}
