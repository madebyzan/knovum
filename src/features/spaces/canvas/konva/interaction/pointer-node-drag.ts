import type { CanvasPoint } from "../../core/contracts/canvas-editor-port";

type PointerDragTarget = { kind: "node"; id: string } | { kind: "structure"; id: string };

export interface PointerNodeDragBridge {
  begin(target: PointerDragTarget, startWorldPoint: CanvasPoint): boolean;
  move(worldPoint: CanvasPoint, screenPoint?: CanvasPoint): void;
  end(): Promise<void>;
  cancel(): void;
}

const DRAG_THRESHOLD_PX = 3;

interface PendingDrag {
  pointerId: number;
  target: PointerDragTarget;
  originClient: CanvasPoint;
  originWorld: CanvasPoint;
  started: boolean;
}

/**
 * Unified press-and-drag state machine for content nodes, groups, and sections.
 * Replaces Konva's native `draggable` move path so single-node, multi-node, group, and
 * section drags all execute through one deterministic pointer-driven pipeline.
 */
export function createPointerNodeDragState(
  bridge: PointerNodeDragBridge | undefined,
  reportError: (error: unknown) => void,
) {
  let pending: PendingDrag | undefined;

  return {
    arm(
      pointerId: number,
      target: PointerDragTarget,
      originClient: CanvasPoint,
      originWorld: CanvasPoint,
    ) {
      if (!bridge) return;
      if (pending?.started) bridge.cancel();
      pending = {
        pointerId,
        target,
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
        if (!bridge.begin(pending.target, pending.originWorld)) {
          pending = undefined;
          return false;
        }
        pending.started = true;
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
