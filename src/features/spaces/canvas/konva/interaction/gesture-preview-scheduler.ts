import type { CanvasPoint } from "../../core/contracts/canvas-editor-port";
import type { CanvasGestureFeedback } from "./canvas-snapping";
import type { StructureGestureCommand } from "./structure-gesture-preview";

export interface PendingStructurePreview {
  command: StructureGestureCommand;
  guides?: CanvasGestureFeedback["guides"];
  anchors?: CanvasGestureFeedback["anchors"];
  dropDelta?: CanvasPoint;
}

interface GesturePreviewSchedulerHandlers {
  onMoveDelta(delta: CanvasPoint): void;
  onPreview(preview: PendingStructurePreview): void;
}

/** Coalesces structure gesture move deltas and transform previews to at most one rAF per VSync. */
export function createGesturePreviewScheduler(handlers: GesturePreviewSchedulerHandlers) {
  let rafId: number | undefined;
  let pendingMoveDelta: CanvasPoint | undefined;
  let pendingPreview: PendingStructurePreview | undefined;

  function drainPending() {
    const moveDelta = pendingMoveDelta;
    pendingMoveDelta = undefined;
    const preview = pendingPreview;
    pendingPreview = undefined;
    if (moveDelta) handlers.onMoveDelta(moveDelta);
    else if (preview) handlers.onPreview(preview);
  }

  function ensureRaf() {
    if (rafId !== undefined) return;
    rafId = requestAnimationFrame(() => {
      rafId = undefined;
      drainPending();
    });
  }

  return {
    isScheduled: () => rafId !== undefined,
    scheduleMove(delta: CanvasPoint) {
      pendingMoveDelta = delta;
      ensureRaf();
    },
    schedulePreview(preview: PendingStructurePreview) {
      pendingPreview = preview;
      ensureRaf();
    },
    flush() {
      if (rafId !== undefined) {
        cancelAnimationFrame(rafId);
        rafId = undefined;
      }
      drainPending();
    },
    cancel() {
      if (rafId !== undefined) {
        cancelAnimationFrame(rafId);
        rafId = undefined;
      }
      pendingMoveDelta = undefined;
      pendingPreview = undefined;
    },
  };
}
