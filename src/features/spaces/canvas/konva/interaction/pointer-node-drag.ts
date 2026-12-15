import type { CanvasPoint } from "../../core/contracts/canvas-editor-port";

export interface PointerNodeDragBridge {
  begin(nodeId: string, startWorldPoint: CanvasPoint): void;
  move(worldPoint: CanvasPoint, screenPoint?: CanvasPoint): void;
  end(): Promise<void>;
  cancel(): void;
}

const DRAG_THRESHOLD_PX = 3;

interface PendingDrag {
  pointerId: number;
  nodeId: string;
  originClient: CanvasPoint;
  originWorld: CanvasPoint;
  started: boolean;
}

/**
 * Tracks a press-and-drag gesture initiated on a spatially hit-tested canvas node without
 * requiring a pre-mounted Konva draggable proxy shape.
 */
export function createPointerNodeDragState(
  bridge: PointerNodeDragBridge | undefined,
  reportError: (error: unknown) => void,
) {
  let pending: PendingDrag | undefined;

  return {
    arm(pointerId: number, nodeId: string, originClient: CanvasPoint, originWorld: CanvasPoint) {
      if (!bridge) return;
      if (pending?.started) bridge.cancel();
      pending = {
        pointerId,
        nodeId,
        originClient,
        originWorld: { ...originWorld },
        started: false,
      };
    },
    owns(pointerId: number): boolean {
      return pending?.pointerId === pointerId;
    },
    move(
      pointerId: number,
      clientPoint: CanvasPoint,
      worldPoint: CanvasPoint,
      screenPoint?: CanvasPoint,
    ): boolean {
      if (!pending || pending.pointerId !== pointerId || !bridge) return false;
      if (!pending.started) {
        const distance = Math.hypot(
          clientPoint.x - pending.originClient.x,
          clientPoint.y - pending.originClient.y,
        );
        if (distance < DRAG_THRESHOLD_PX) return false;
        pending.started = true;
        bridge.begin(pending.nodeId, pending.originWorld);
      }
      bridge.move(worldPoint, screenPoint);
      return true;
    },
    finish(pointerId?: number) {
      if (!pending || (pointerId !== undefined && pending.pointerId !== pointerId)) return;
      const started = pending.started;
      pending = undefined;
      if (started) void bridge?.end().catch(reportError);
    },
    cancel() {
      if (!pending) return;
      const started = pending.started;
      pending = undefined;
      if (started) bridge?.cancel();
    },
  };
}
