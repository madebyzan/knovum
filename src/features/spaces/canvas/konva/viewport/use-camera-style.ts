import { onScopeDispose, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import type { CanvasCamera } from "./canvas-camera";

/**
 * The declarations that put a world-space layer under the camera, and publish its zoom so content can
 * stay screen-sized inside it. When `compositing` is true (active pan/zoom), the layer promotes to a
 * GPU compositor layer with `translate3d` and `will-change: transform`; once settled, promotion is
 * cleared so macOS WKWebView re-rasterizes card text and images at native HiDPI `contentsScale`.
 */
export function worldTransform(
  { x, y, zoom }: CanvasViewport,
  { compositing = false }: { compositing?: boolean } = {},
): Record<string, string> {
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const snappedX = Math.round(x * dpr) / dpr;
  const snappedY = Math.round(y * dpr) / dpr;
  return {
    transform: compositing
      ? `translate3d(${snappedX}px, ${snappedY}px, 0) scale(${zoom})`
      : `translate(${snappedX}px, ${snappedY}px) scale(${zoom})`,
    "--canvas-zoom": String(zoom),
    "will-change": compositing ? "transform" : "",
  };
}

/**
 * Keeps one element aligned with the live camera.
 *
 * Elements that are anchored to world coordinates but sized in screen pixels cannot wait for the settled
 * camera: a reactive style binding would re-render their component on every frame of a pan. They write the
 * camera-dependent declarations imperatively instead, skipping unchanged properties so constant custom
 * properties like `--canvas-zoom` never trigger subtree style recalculations during a pan.
 */
export function useCameraStyle(
  camera: CanvasCamera,
  element: MaybeRefOrGetter<HTMLElement | null>,
  declarations: (camera: CanvasViewport) => Record<string, string>,
  reapplyTrigger?: MaybeRefOrGetter<unknown>,
) {
  let lastTarget: HTMLElement | null = null;
  const applied = new Map<string, string>();

  function apply(value: CanvasViewport) {
    const target = toValue(element);
    if (!target) return;
    if (target !== lastTarget) {
      lastTarget = target;
      applied.clear();
    }
    for (const [property, declaration] of Object.entries(declarations(value))) {
      if (applied.get(property) === declaration) continue;
      applied.set(property, declaration);
      if (declaration) target.style.setProperty(property, declaration);
      else target.style.removeProperty(property);
    }
  }

  const stopFrames = camera.observeFrames(apply);
  const stopReset = camera.observeReset(apply);
  watch(
    reapplyTrigger ? [() => toValue(element), () => toValue(reapplyTrigger)] : () => toValue(element),
    () => apply(camera.get()),
    { flush: "post", immediate: true },
  );
  onScopeDispose(() => {
    stopFrames();
    stopReset();
  });
}
