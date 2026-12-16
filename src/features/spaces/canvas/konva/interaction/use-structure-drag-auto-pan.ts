import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import { createStructureIndex } from "../../../model/structure/structure-index";
import type { CanvasPoint } from "../../core/contracts/canvas-editor-port";
import { canvasPointFromScreen } from "../../core/viewport-math";
import type { useStageViewport } from "../viewport/use-stage-viewport";
import { useCanvasEdgeAutoPan } from "./use-canvas-edge-auto-pan";
import type { useStructureGestureSession } from "./use-structure-gesture-session";

interface StructureDragAutoPanOptions {
  gestures: ReturnType<typeof useStructureGestureSession>;
  snapshot(): SpaceEditSnapshot;
  onBegin(): void;
  viewport: ReturnType<typeof useStageViewport>;
}

export function useStructureDragAutoPan(options: StructureDragAutoPanOptions) {
  let active = false;
  const autoPan = useCanvasEdgeAutoPan({
    onPan: ({ screenPoint }) => {
      if (active) {
        options.gestures.movePointerTo(canvasPointFromScreen(screenPoint, options.viewport.getViewport()));
      }
    },
    setViewport: options.viewport.setViewport,
    size: options.viewport.size,
    viewport: options.viewport.getViewport,
  });

  function beginStructurePointer(structureNodeId: string, startWorldPoint: CanvasPoint) {
    options.onBegin();
    if (options.gestures.beginPointerMove(structureNodeId, startWorldPoint)) active = true;
  }

  function beginNodePointer(nodeId: string, startWorldPoint: CanvasPoint) {
    const id = createStructureIndex(options.snapshot().structure).structureNodeIdByNodeId.get(nodeId);
    if (!id) return;
    beginStructurePointer(id, startWorldPoint);
  }

  function movePointer(worldPoint: CanvasPoint, screenPoint?: CanvasPoint) {
    if (!active) return;
    options.gestures.movePointerTo(worldPoint);
    if (screenPoint) autoPan.update(screenPoint);
  }

  async function end() {
    autoPan.stop();
    active = false;
    await options.gestures.finish();
  }

  function cancel() {
    autoPan.stop();
    active = false;
    options.gestures.cancel();
  }

  return { beginNodePointer, beginStructurePointer, cancel, end, movePointer };
}
