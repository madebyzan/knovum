import { inject, onScopeDispose, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasPoint, CanvasViewport } from "../../../canvas/core/contracts/canvas-editor-port";
import { canvasOverlayCameraKey } from "../../../canvas/konva/canvas-overlay-camera";
import { getCanvasEditorSession } from "../../../session/canvas/editor-session";

/**
 * Anchors a 1:1 viewport-space floating surface directly beneath a canvas world point using
 * integer CSS pixel coordinates (`left`/`top`). Keeping the surface out of world-space `scale()`
 * and free of `transform`/`will-change: transform` eliminates WebKit subpixel rasterization
 * jitter when hovering interactive controls, icons, and chips inside the surface.
 */
export function useCanvasScreenAnchor(
  element: MaybeRefOrGetter<HTMLElement | null>,
  anchor: () => CanvasPoint,
  offsetY: number,
) {
  const overlayCamera = inject(canvasOverlayCameraKey, undefined);
  const editorSession = getCanvasEditorSession();

  function currentViewport(): CanvasViewport | undefined {
    return overlayCamera?.get() ?? editorSession.viewport.value;
  }

  function apply(viewport = currentViewport()) {
    const target = toValue(element);
    if (!target || !viewport) return;
    const point = anchor();
    const left = Math.round(viewport.x + point.x * viewport.zoom - target.offsetWidth / 2);
    const top = Math.round(viewport.y + point.y * viewport.zoom + offsetY);
    target.style.left = `${left}px`;
    target.style.top = `${top}px`;
  }

  if (overlayCamera) {
    const stop = overlayCamera.observeFrames(apply);
    onScopeDispose(stop);
  } else {
    watch(editorSession.viewport, (viewport) => apply(viewport), { flush: "post" });
  }

  watch(
    () => {
      const point = anchor();
      return [toValue(element), point.x, point.y] as const;
    },
    () => apply(),
    { flush: "post", immediate: true },
  );
}
