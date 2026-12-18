import type { InjectionKey } from "vue";

import type { CanvasViewport } from "../core/contracts/canvas-editor-port";

/**
 * Live read-only camera feed for viewport-space overlays anchored to canvas world coordinates.
 * Surfaces mounted at 1:1 screen pixels use this to track pan/zoom imperatively without living
 * inside a scaled world transform layer.
 */
export interface CanvasOverlayCamera {
  get(): CanvasViewport;
  observeFrames(observer: (viewport: CanvasViewport) => void): () => void;
}

export const canvasOverlayCameraKey: InjectionKey<CanvasOverlayCamera> = Symbol(
  "knovum-canvas-overlay-camera",
);
