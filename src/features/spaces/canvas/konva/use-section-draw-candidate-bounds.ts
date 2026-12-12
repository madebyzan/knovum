import { compact } from "es-toolkit";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import type { SpaceEditSnapshot } from "../../model/structure/schema/edit-snapshot";
import { sectionDrawCandidateIds } from "../../structure/section-draw-candidates";
import type { CanvasRect } from "../core/contracts/canvas-editor-port";

export function useSectionDrawCandidateBounds(
  draft: MaybeRefOrGetter<CanvasRect | undefined>,
  snapshot: () => SpaceEditSnapshot,
  structureBoundsById: MaybeRefOrGetter<ReadonlyMap<string, CanvasRect>>,
) {
  return computed(() => {
    const frame = toValue(draft);
    if (!frame) return [];
    const boundsById = toValue(structureBoundsById);
    return compact(sectionDrawCandidateIds(snapshot(), frame).map((id) => boundsById.get(id)));
  });
}
