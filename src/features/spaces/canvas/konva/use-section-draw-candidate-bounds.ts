import { compact } from "es-toolkit";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import type { SpaceEditSnapshot } from "../../model/structure/schema/edit-snapshot";
import { sectionDrawCandidateIds } from "../../structure/section-draw-candidates";
import type { CanvasRect } from "../core/contracts/canvas-editor-port";

const EMPTY_BOUNDS: readonly CanvasRect[] = [];

export function useSectionDrawCandidateBounds(
  draft: MaybeRefOrGetter<CanvasRect | undefined>,
  snapshot: () => SpaceEditSnapshot,
  structureBoundsById: MaybeRefOrGetter<ReadonlyMap<string, CanvasRect>>,
) {
  let previousIds: readonly string[] = [];
  let previousBoundsById: ReadonlyMap<string, CanvasRect> | undefined;
  let previousResult: readonly CanvasRect[] = EMPTY_BOUNDS;

  return computed(() => {
    const frame = toValue(draft);
    if (!frame) {
      previousIds = [];
      previousBoundsById = undefined;
      previousResult = EMPTY_BOUNDS;
      return EMPTY_BOUNDS;
    }
    const boundsById = toValue(structureBoundsById);
    const nextIds = sectionDrawCandidateIds(snapshot(), frame);
    if (
      boundsById === previousBoundsById &&
      nextIds.length === previousIds.length &&
      nextIds.every((id, index) => id === previousIds[index])
    ) {
      return previousResult;
    }
    previousIds = nextIds;
    previousBoundsById = boundsById;
    previousResult = nextIds.length ? compact(nextIds.map((id) => boundsById.get(id))) : EMPTY_BOUNDS;
    return previousResult;
  });
}
