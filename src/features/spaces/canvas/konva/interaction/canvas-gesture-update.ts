import type { CanvasNodeAppearance, CanvasNodeFrameUpdate } from "../../core/schema/document";

export interface CanvasGestureUpdate extends CanvasNodeFrameUpdate {
  appearance?: CanvasNodeAppearance | null;
}
