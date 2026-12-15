import { watch } from "vue";

import type { CanvasDocumentV1 } from "../../core/schema/document";
import type { CanvasDocumentModel } from "./canvas-document-model";
import { sameCanvasViewport } from "./canvas-document-mutations";

export function useCanvasDocumentSync(
  source: () => CanvasDocumentV1,
  model: CanvasDocumentModel,
  resetViewport: (viewport: CanvasDocumentV1["viewport"]) => void,
  getViewport: () => CanvasDocumentV1["viewport"],
  spaceId?: () => string,
) {
  watch(
    [source, () => spaceId?.()],
    ([next, nextSpaceId], [previous, prevSpaceId]) => {
      const spaceChanged = spaceId !== undefined && nextSpaceId !== prevSpaceId;
      if (!spaceChanged && next === model.document) return;
      if (spaceChanged || !sameCanvasViewport(next.viewport, previous.viewport)) {
        // Replace the model FIRST so scene projections, visibility index, and overview layers
        // immediately reference the incoming Space's nodes before `resetViewport` snaps the
        // camera, recomputes visibility, and draws the stage.
        model.replace(next);
        resetViewport(next.viewport);
        return;
      }
      const viewport = getViewport();
      if (sameCanvasViewport(next.viewport, viewport)) model.replace(next);
      else model.applyLocalDocument({ ...next, viewport: { ...viewport } });
    },
    { flush: "sync" },
  );
}
