import { watch } from "vue";

import type { CanvasDocumentV1 } from "../../core/schema/document";
import type { CanvasDocumentModel } from "./canvas-document-model";
import { sameCanvasViewport } from "./canvas-document-mutations";

export function useCanvasDocumentSync(
  source: () => CanvasDocumentV1,
  model: CanvasDocumentModel,
  setViewport: (viewport: CanvasDocumentV1["viewport"]) => void,
  getViewport: () => CanvasDocumentV1["viewport"],
  spaceId?: () => string,
) {
  watch(
    [source, () => spaceId?.()],
    ([next, nextSpaceId], [previous, prevSpaceId]) => {
      const spaceChanged = spaceId !== undefined && nextSpaceId !== prevSpaceId;
      if (!spaceChanged && next === model.document) return;
      if (spaceChanged || !sameCanvasViewport(next.viewport, previous.viewport)) {
        setViewport(next.viewport);
        model.replace(next);
        return;
      }
      const viewport = getViewport();
      if (sameCanvasViewport(next.viewport, viewport)) model.replace(next);
      else model.applyLocalDocument({ ...next, viewport: { ...viewport } });
    },
    { flush: "sync" },
  );
}
