import type Konva from "konva";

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
  let activeMode: "konva" | "pointer" | undefined;
  const autoPan = useCanvasEdgeAutoPan({
    onPan: ({ screenPoint }) => {
      if (activeMode === "konva") options.gestures.move();
      else if (activeMode === "pointer") {
        options.gestures.movePointerTo(canvasPointFromScreen(screenPoint, options.viewport.getViewport()));
      }
    },
    setViewport: options.viewport.setViewport,
    size: options.viewport.size,
    viewport: options.viewport.getViewport,
  });

  function begin(structureNodeId: string, event: Konva.KonvaEventObject<DragEvent>) {
    activeMode = "konva";
    options.onBegin();
    options.gestures.beginMove(structureNodeId, event.target);
  }

  function beginNode(nodeId: string, event: Konva.KonvaEventObject<DragEvent>) {
    const id = createStructureIndex(options.snapshot().structure).structureNodeIdByNodeId.get(nodeId);
    if (!id) throw new Error(`Content structure is unavailable: ${nodeId}`);
    begin(id, event);
  }

  function beginNodePointer(nodeId: string, startWorldPoint: CanvasPoint) {
    const id = createStructureIndex(options.snapshot().structure).structureNodeIdByNodeId.get(nodeId);
    if (!id) return;
    activeMode = "pointer";
    options.onBegin();
    options.gestures.beginPointerMove(id, startWorldPoint);
  }

  function move(event: Konva.KonvaEventObject<DragEvent>) {
    if (activeMode !== "konva") return;
    options.gestures.move();
    const point = event.target.getStage()?.getPointerPosition();
    if (point) autoPan.update(point);
  }

  function movePointer(worldPoint: CanvasPoint, screenPoint?: CanvasPoint) {
    if (activeMode !== "pointer") return;
    options.gestures.movePointerTo(worldPoint);
    if (screenPoint) autoPan.update(screenPoint);
  }

  async function end() {
    autoPan.stop();
    activeMode = undefined;
    await options.gestures.finish();
  }

  function cancel() {
    autoPan.stop();
    activeMode = undefined;
  }

  return { begin, beginNode, beginNodePointer, cancel, end, move, movePointer };
}
