import { watch } from "vue";

import type { CanvasDocumentV1 } from "../../core/schema/document";
import type { CanvasDocumentModel } from "./canvas-document-model";
import { sameCanvasViewport } from "./canvas-document-mutations";

interface CanvasDocumentSyncOptions {
  source: () => CanvasDocumentV1;
  model: CanvasDocumentModel;
  resetViewport: (viewport: CanvasDocumentV1["viewport"]) => void;
  getViewport: () => CanvasDocumentV1["viewport"];
  spaceId?: () => string;
}

export function useCanvasDocumentSync(options: CanvasDocumentSyncOptions) {
  watch(
    [options.source, () => options.spaceId?.()],
    ([next, nextSpaceId], [previous, prevSpaceId]) => {
      const spaceChanged = options.spaceId !== undefined && nextSpaceId !== prevSpaceId;
      if (!spaceChanged && next === options.model.document) return;
      if (spaceChanged || !sameCanvasViewport(next.viewport, previous.viewport)) {
        // Replace the model FIRST so scene projections, visibility index, and overview layers
        // immediately reference the incoming Space's nodes before `resetViewport` snaps the
        // camera, recomputes visibility, and draws the stage.
        options.model.replace(next);
        options.resetViewport(next.viewport);
        return;
      }
      const viewport = options.getViewport();
      if (sameCanvasViewport(next.viewport, viewport)) options.model.replace(next);
      else options.model.applyLocalDocument({ ...next, viewport: { ...viewport } });
    },
    { flush: "sync" },
  );
}
