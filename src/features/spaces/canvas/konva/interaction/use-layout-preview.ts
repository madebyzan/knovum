import { useRafFn } from "@vueuse/core";
import { shallowRef } from "vue";

import type { CanvasGestureUpdate } from "./canvas-gesture-update";

export function useLayoutPreview() {
  const gestureUpdateByNodeId = shallowRef(new Map<string, CanvasGestureUpdate>());
  let queued: readonly CanvasGestureUpdate[] = [];
  const commitRaf = useRafFn(
    () => {
      gestureUpdateByNodeId.value = new Map(queued.map((layout) => [layout.nodeId, layout]));
    },
    { immediate: false, once: true },
  );

  function update(next: readonly CanvasGestureUpdate[]) {
    if (!next.length) {
      commitRaf.pause();
      queued = [];
      gestureUpdateByNodeId.value = new Map();
      return;
    }
    queued = next;
    commitRaf.resume();
  }

  return { gestureUpdateByNodeId, update };
}
