import { shallowReactive, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasGestureUpdate } from "../interaction/canvas-gesture-update";
import type { CanvasSceneRelation } from "./canvas-scene";
import {
  projectCanvasScenePreview,
  type CanvasScenePreview,
  type CanvasScenePreviewIndex,
} from "./scene-preview";

export function useCanvasScenePreview(
  index: MaybeRefOrGetter<CanvasScenePreviewIndex>,
  gestureUpdateByNodeId: MaybeRefOrGetter<ReadonlyMap<string, CanvasGestureUpdate>>,
): CanvasScenePreview {
  const layoutByNodeId = shallowReactive(new Map<string, CanvasNodeLayoutV1>());
  const relationById = shallowReactive(new Map<string, CanvasSceneRelation>());
  watch(
    [() => toValue(index), () => toValue(gestureUpdateByNodeId)],
    ([currentIndex, currentUpdates]) => {
      const projected = projectCanvasScenePreview(currentIndex, currentUpdates);
      synchronizePreviewMap(layoutByNodeId, projected.layoutByNodeId);
      synchronizePreviewMap(relationById, projected.relationById);
    },
    { immediate: true, flush: "sync" },
  );
  return { layoutByNodeId, relationById };
}

function synchronizePreviewMap<K, V>(target: Map<K, V>, source: ReadonlyMap<K, V>) {
  for (const key of target.keys()) if (!source.has(key)) target.delete(key);
  for (const [key, value] of source) target.set(key, value);
}
