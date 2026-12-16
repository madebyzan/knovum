import { useEventListener, useTimeoutFn } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { WorldBounds } from "../../../model/structure/world-bounds";
import type { CanvasEditorPort, CanvasViewport } from "../../core/contracts/canvas-editor-port";
import { normalizedWheelDelta, zoomViewportAt } from "../../core/viewport-math";
import {
  isPointInMinimapRect,
  minimapPointToWorld,
  resolveMinimapNavigationTarget,
  viewportCenteredAtWorld,
  type MinimapTransform,
  type MinimapViewportProjection,
} from "../minimap-transform";

interface MinimapNavigationOptions {
  readonly surface: MaybeRefOrGetter<HTMLElement | null>;
  readonly editor: () => CanvasEditorPort | undefined;
  readonly viewport: () => CanvasViewport | undefined;
  readonly hostSize: () => { readonly width: number; readonly height: number };
  readonly transform: () => MinimapTransform | undefined;
  readonly viewportProjection: () => MinimapViewportProjection | undefined;
  readonly targets?: () => readonly WorldBounds[];
}

interface SurfaceOrigin {
  readonly left: number;
  readonly top: number;
}

type DragSession =
  | {
      readonly mode: "viewport-drag";
      readonly pointerId: number;
      readonly startX: number;
      readonly startY: number;
      readonly startViewport: CanvasViewport;
      readonly scale: number;
      readonly releaseGesture: () => void;
    }
  | {
      readonly mode: "scrub";
      readonly pointerId: number;
      readonly startX: number;
      readonly startY: number;
      readonly origin: SurfaceOrigin;
      readonly moved: boolean;
      readonly releaseGesture?: () => void;
    };

const DRAG_THRESHOLD_PX = 3;
const WHEEL_GESTURE_HOLD_MS = 120;

/**
 * Owns direct-manipulation panning, click-to-jump, wheel navigation, and double-click fit on the
 * mini map. Engages the canvas's GPU pan-gesture pipeline (`beginViewportGesture` + `panViewport`)
 * and tracks pointer motion synchronously on `globalThis` so dragging stays 60fps outside the map
 * bounds without duplicate event processing or leaked camera holds.
 */
export function useMinimapNavigation(options: MinimapNavigationOptions) {
  const session = shallowRef<DragSession>();
  const dragging = computed(() => session.value !== undefined);
  let releaseWheelGesture: (() => void) | undefined;
  let trackingWindow = false;
  let lastHandledMove: PointerEvent | undefined;

  function endWheelGesture() {
    const release = releaseWheelGesture;
    releaseWheelGesture = undefined;
    release?.();
  }

  const wheelGestureTimeout = useTimeoutFn(endWheelGesture, WHEEL_GESTURE_HOLD_MS, { immediate: false });

  function cancelWheelGesture() {
    wheelGestureTimeout.stop();
    endWheelGesture();
  }

  function detachWindowListeners() {
    if (!trackingWindow) return;
    trackingWindow = false;
    globalThis.removeEventListener("pointermove", applyPointerMove);
    globalThis.removeEventListener("pointerup", onPointerUp);
    globalThis.removeEventListener("pointercancel", onPointerUp);
  }

  function attachWindowListeners() {
    if (trackingWindow) return;
    trackingWindow = true;
    globalThis.addEventListener("pointermove", applyPointerMove, { passive: true });
    globalThis.addEventListener("pointerup", onPointerUp);
    globalThis.addEventListener("pointercancel", onPointerUp);
  }

  function releaseCapture(pointerId: number) {
    const element = toValue(options.surface);
    if (!element?.hasPointerCapture?.(pointerId)) return;
    try {
      element.releasePointerCapture(pointerId);
    } catch {
      // Ignore release errors when the pointer or surface is already gone.
    }
  }

  function endSession() {
    const active = session.value;
    if (!active) return;
    session.value = undefined;
    detachWindowListeners();
    try {
      releaseCapture(active.pointerId);
    } finally {
      active.releaseGesture?.();
    }
  }

  function cancelAll() {
    cancelWheelGesture();
    endSession();
  }

  function surfaceOrigin(): SurfaceOrigin | undefined {
    const rect = toValue(options.surface)?.getBoundingClientRect();
    return rect ? { left: rect.left, top: rect.top } : undefined;
  }

  function centerAtClient(clientX: number, clientY: number, origin: SurfaceOrigin, mode: "animate" | "pan") {
    const editor = options.editor();
    const viewport = options.viewport();
    const transform = options.transform();
    if (!editor || !viewport || !transform) return;
    const hostSize = options.hostSize();
    const point = { x: clientX - origin.left, y: clientY - origin.top };
    const targets = options.targets?.();
    const worldPoint = targets
      ? resolveMinimapNavigationTarget({ point, transform, zoom: viewport.zoom, hostSize, targets })
      : minimapPointToWorld(point, transform);
    const next = viewportCenteredAtWorld(worldPoint, viewport.zoom, hostSize);
    if (mode === "animate") editor.navigateViewport(next);
    else editor.panViewport(next);
  }

  function readPointerContext() {
    const editor = options.editor();
    const projection = options.viewportProjection();
    const transform = options.transform();
    const viewport = options.viewport();
    const origin = surfaceOrigin();
    if (!editor || !projection || !transform || !viewport || !origin) return undefined;
    return { editor, projection, transform, viewport, origin };
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    const context = readPointerContext();
    if (!context) return;
    event.preventDefault();
    cancelAll();
    try {
      toValue(options.surface)?.setPointerCapture?.(event.pointerId);
    } catch {
      // Window-level listeners still track the drag if capture is unavailable.
    }
    const point = { x: event.clientX - context.origin.left, y: event.clientY - context.origin.top };
    if (context.projection.intersectsMap && isPointInMinimapRect(point, context.projection.rect)) {
      session.value = {
        mode: "viewport-drag",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startViewport: context.viewport,
        scale: context.transform.scale,
        releaseGesture: context.editor.beginViewportGesture(),
      };
      attachWindowListeners();
      return;
    }
    session.value = {
      mode: "scrub",
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: context.origin,
      moved: false,
    };
    attachWindowListeners();
    centerAtClient(event.clientX, event.clientY, context.origin, "animate");
  }

  function applyScrubMove(active: Extract<DragSession, { mode: "scrub" }>, event: PointerEvent) {
    const moved =
      active.moved ||
      Math.hypot(event.clientX - active.startX, event.clientY - active.startY) > DRAG_THRESHOLD_PX;
    if (!moved) return;
    if (!active.moved) {
      const releaseGesture = options.editor()?.beginViewportGesture();
      session.value = { ...active, moved: true, ...(releaseGesture ? { releaseGesture } : {}) };
    }
    centerAtClient(event.clientX, event.clientY, active.origin, "pan");
  }

  function applyPointerMove(event: PointerEvent) {
    if (event === lastHandledMove) return;
    lastHandledMove = event;
    const active = session.value;
    if (!active || active.pointerId !== event.pointerId) return;
    if (event.isTrusted && event.buttons === 0) {
      endSession();
      return;
    }
    if (active.mode === "scrub") {
      applyScrubMove(active, event);
      return;
    }
    const editor = options.editor();
    if (!editor) return;
    const worldDx = (event.clientX - active.startX) / active.scale;
    const worldDy = (event.clientY - active.startY) / active.scale;
    editor.panViewport({
      x: active.startViewport.x - worldDx * active.startViewport.zoom,
      y: active.startViewport.y - worldDy * active.startViewport.zoom,
      zoom: active.startViewport.zoom,
    });
  }

  function onPointerUp(event: PointerEvent) {
    if (session.value?.pointerId === event.pointerId) endSession();
  }

  function onWheel(event: WheelEvent) {
    event.preventDefault();
    if (session.value) return;
    const editor = options.editor();
    const viewport = options.viewport();
    if (!editor || !viewport) return;
    releaseWheelGesture ??= editor.beginViewportGesture();
    wheelGestureTimeout.start();
    const hostSize = options.hostSize();
    const delta = normalizedWheelDelta(event, hostSize.height);
    if (event.ctrlKey || event.metaKey) {
      const center = { x: hostSize.width / 2, y: hostSize.height / 2 };
      editor.panViewport(zoomViewportAt(viewport, center, viewport.zoom * Math.exp(-delta.y * 0.002)));
      return;
    }
    editor.panViewport({ x: viewport.x - delta.x, y: viewport.y - delta.y, zoom: viewport.zoom });
  }

  function onDoubleClick() {
    options.editor()?.zoomToFit();
  }

  watch(options.editor, cancelAll, { flush: "sync" });
  useEventListener(globalThis, "keydown", (event: KeyboardEvent) => {
    if (event.key === "Escape" && session.value) endSession();
  });
  useEventListener(globalThis, "blur", cancelAll);
  onScopeDispose(cancelAll);

  return {
    cancel: cancelAll,
    dragging,
    onDoubleClick,
    onPointerCancel: onPointerUp,
    onPointerDown,
    onPointerMove: applyPointerMove,
    onPointerUp,
    onWheel,
  };
}
