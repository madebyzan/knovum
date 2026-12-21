import { useElementSize } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { computed, shallowRef, type Ref } from "vue";

import type { CanvasViewport } from "../../../canvas/core/contracts/canvas-editor-port";
import { normalizedWheelDelta, zoomViewportAt } from "../../../canvas/core/viewport-math";
import type { MindMapLayoutBounds, MindMapLayoutNode } from "../../../model/mind-map/mind-map-document";

const MIN_MIND_MAP_ZOOM = 0.25;
const MAX_MIND_MAP_ZOOM = 2.0;
const FIT_MARGIN_PX = 48;
const MAX_AUTO_FIT_ZOOM = 1.0;

export function useMindMapCamera(viewportEl: Ref<HTMLElement | null>) {
  const { width: viewportWidthPx, height: viewportHeightPx } = useElementSize(viewportEl);
  const camera = shallowRef<CanvasViewport>({ x: 0, y: 0, zoom: 1 });
  const panning = shallowRef(false);
  const animated = shallowRef(false);

  let panPointerId: number | undefined;
  let panOriginX = 0;
  let panOriginY = 0;
  let cameraOriginX = 0;
  let cameraOriginY = 0;

  const zoomPercent = computed(() => Math.round(camera.value.zoom * 100));

  const stageTransformStyle = computed(() => ({
    transform: `translate3d(${camera.value.x.toFixed(1)}px, ${camera.value.y.toFixed(1)}px, 0) scale(${camera.value.zoom.toFixed(4)})`,
  }));

  function fitBounds(bounds: MindMapLayoutBounds, animate = true) {
    const viewW = viewportWidthPx.value;
    const viewH = viewportHeightPx.value;
    if (viewW <= 0 || viewH <= 0) return;

    const contentW = Math.max(1, bounds.maxXPx - bounds.minXPx);
    const contentH = Math.max(1, bounds.maxYPx - bounds.minYPx);
    const availableW = Math.max(120, viewW - FIT_MARGIN_PX * 2);
    const availableH = Math.max(120, viewH - FIT_MARGIN_PX * 2);
    const zoom = clamp(
      Math.min(availableW / contentW, availableH / contentH),
      MIN_MIND_MAP_ZOOM,
      MAX_AUTO_FIT_ZOOM,
    );
    const centerX = (bounds.minXPx + bounds.maxXPx) / 2;
    const centerY = (bounds.minYPx + bounds.maxYPx) / 2;

    animated.value = animate;
    camera.value = {
      x: viewW / 2 - centerX * zoom,
      y: viewH / 2 - centerY * zoom,
      zoom,
    };
  }

  function ensureNodeVisible(node: MindMapLayoutNode) {
    const viewW = viewportWidthPx.value;
    const viewH = viewportHeightPx.value;
    if (viewW <= 0 || viewH <= 0) return;
    const current = camera.value;
    const screenLeft = node.xPx * current.zoom + current.x;
    const screenRight = (node.xPx + node.widthPx) * current.zoom + current.x;
    const screenTop = node.yPx * current.zoom + current.y;
    const screenBottom = (node.yPx + node.heightPx) * current.zoom + current.y;
    const pad = 64;

    let nextX = current.x;
    let nextY = current.y;
    if (screenLeft < pad) nextX += pad - screenLeft;
    else if (screenRight > viewW - pad) nextX -= screenRight - (viewW - pad);
    if (screenTop < pad) nextY += pad - screenTop;
    else if (screenBottom > viewH - pad) nextY -= screenBottom - (viewH - pad);

    if (nextX !== current.x || nextY !== current.y) {
      animated.value = true;
      camera.value = { ...current, x: nextX, y: nextY };
    }
  }

  function zoomByFactor(factor: number) {
    const viewW = viewportWidthPx.value;
    const viewH = viewportHeightPx.value;
    const center = { x: viewW / 2, y: viewH / 2 };
    const nextZoom = clamp(camera.value.zoom * factor, MIN_MIND_MAP_ZOOM, MAX_MIND_MAP_ZOOM);
    animated.value = true;
    camera.value = zoomViewportAt(camera.value, center, nextZoom);
  }

  function handleWheel(event: WheelEvent) {
    const element = viewportEl.value;
    if (!element) return;
    event.preventDefault();
    animated.value = false;
    const delta = normalizedWheelDelta(event, viewportHeightPx.value || 600);
    if (event.ctrlKey || event.metaKey) {
      const rect = element.getBoundingClientRect();
      const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const targetZoom = clamp(
        camera.value.zoom * Math.exp(-delta.y * 0.0025),
        MIN_MIND_MAP_ZOOM,
        MAX_MIND_MAP_ZOOM,
      );
      camera.value = zoomViewportAt(camera.value, pointer, targetZoom);
      return;
    }
    camera.value = {
      ...camera.value,
      x: camera.value.x - delta.x,
      y: camera.value.y - delta.y,
    };
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("[data-mind-map-node-id], [data-mind-map-chrome]")) return;
    const element = viewportEl.value;
    if (!element) return;
    panPointerId = event.pointerId;
    panOriginX = event.clientX;
    panOriginY = event.clientY;
    cameraOriginX = camera.value.x;
    cameraOriginY = camera.value.y;
    panning.value = true;
    animated.value = false;
    element.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent) {
    if (!panning.value || event.pointerId !== panPointerId) return;
    camera.value = {
      ...camera.value,
      x: cameraOriginX + (event.clientX - panOriginX),
      y: cameraOriginY + (event.clientY - panOriginY),
    };
  }

  function handlePointerUp(event: PointerEvent) {
    if (!panning.value || event.pointerId !== panPointerId) return;
    panning.value = false;
    panPointerId = undefined;
    viewportEl.value?.releasePointerCapture(event.pointerId);
  }

  return {
    camera,
    viewportWidthPx,
    viewportHeightPx,
    zoomPercent,
    panning,
    animated,
    stageTransformStyle,
    fitBounds,
    ensureNodeVisible,
    zoomByFactor,
    handleWheel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  };
}
