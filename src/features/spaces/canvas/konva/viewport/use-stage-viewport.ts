import { useEventListener, useTimeoutFn, useWindowSize } from "@vueuse/core";
import type Konva from "konva";
import { computed, onBeforeUnmount, onScopeDispose, reactive, shallowRef, watch } from "vue";

import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import { zoomViewportAt } from "../../core/viewport-math";
import { createCameraPan } from "./camera-pan";
import { createCanvasCamera } from "./canvas-camera";
import { useStageSurfaceSize } from "./use-stage-surface-size";
import { useViewportSpaceKey } from "./use-viewport-space-key";

const ANIMATION_MS = 240;
const WHEEL_HOLD_MS = 120;
const WHEEL_PIXEL_PER_LINE = 28;
const WHEEL_LINE_HEIGHT_FALLBACK = 800;

interface StageViewportOptions {
  height: () => number;
  width: () => number;
  initialViewport: CanvasViewport;
  navigationEnabled: () => boolean;
  onReset?: (viewport: CanvasViewport) => void;
  project(viewport: CanvasViewport): void;
  commit(viewport: CanvasViewport): void;
}

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

function isScrollableTarget(target: EventTarget | null) {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body) {
    const style = globalThis.getComputedStyle(node);
    const overflowY = style.overflowY;
    const overflowX = style.overflowX;
    if (
      ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight + 1) ||
      ((overflowX === "auto" || overflowX === "scroll") && node.scrollWidth > node.clientWidth + 1)
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function normalizedWheelDelta(event: WheelEvent, pageHeight: number) {
  const multiplier =
    event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? WHEEL_PIXEL_PER_LINE
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? pageHeight || WHEEL_LINE_HEIGHT_FALLBACK
        : 1;
  return { x: event.deltaX * multiplier, y: event.deltaY * multiplier };
}

export function useStageViewport(options: StageViewportOptions) {
  const activeWidth = shallowRef(Math.max(1, options.width()));
  const activeHeight = shallowRef(Math.max(1, options.height()));
  watch(
    [options.width, options.height],
    ([width, height]) => {
      if (width > 0) activeWidth.value = width;
      if (height > 0) activeHeight.value = height;
    },
    { flush: "sync", immediate: true },
  );
  const size = reactive({
    width: computed(() => activeWidth.value),
    height: computed(() => activeHeight.value),
  });
  const surface = useStageSurfaceSize(reactive(useWindowSize({ includeScrollbar: false })));
  const camera = createCanvasCamera({ ...options.initialViewport });
  const zoom = shallowRef(camera.get().zoom);
  const { pressSpaceKey, spacePressed } = useViewportSpaceKey();
  const externalPanHolds = shallowRef(0);
  const animating = shallowRef(false);
  const wheelPanning = shallowRef(false);
  let animationFrameId: number | undefined;
  let releaseAnimationHold: (() => void) | undefined;
  let releaseWheelHold: (() => void) | undefined;

  function stopAnimation() {
    if (animationFrameId !== undefined) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = undefined;
    }
    animating.value = false;
    const release = releaseAnimationHold;
    releaseAnimationHold = undefined;
    release?.();
  }

  const pan = createCameraPan({
    abortAnimation: stopAnimation,
    camera,
    navigationEnabled: options.navigationEnabled,
    spacePressed,
  });

  function endWheelHold() {
    wheelPanning.value = false;
    const release = releaseWheelHold;
    releaseWheelHold = undefined;
    release?.();
  }

  const wheelHoldTimeout = useTimeoutFn(endWheelHold, WHEEL_HOLD_MS, { immediate: false });

  function clearWheelHold() {
    wheelHoldTimeout.stop();
    endWheelHold();
  }

  function touchWheelHold(isZoom: boolean) {
    releaseWheelHold ??= camera.hold();
    wheelPanning.value = !isZoom;
    wheelHoldTimeout.start();
  }

  camera.observeFrames((value) => {
    zoom.value = value.zoom;
    options.project(value);
  });
  camera.observeSettled(options.commit);
  camera.observeReset((value) => {
    zoom.value = value.zoom;
    options.project(value);
    options.onReset?.(value);
  });
  onScopeDispose(() => {
    stopAnimation();
    clearWheelHold();
    camera.dispose();
  });

  function takeCameraControl() {
    stopAnimation();
    pan.release();
    clearWheelHold();
  }

  function flushViewport() {
    takeCameraControl();
    camera.settle();
  }

  function beginViewportGesture() {
    stopAnimation();
    pan.release();
    clearWheelHold();
    const releaseCamera = camera.hold();
    externalPanHolds.value += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      externalPanHolds.value = Math.max(0, externalPanHolds.value - 1);
      releaseCamera();
    };
  }

  function panViewport(next: CanvasViewport) {
    stopAnimation();
    camera.set({ ...next });
  }

  function setViewport(next: CanvasViewport) {
    takeCameraControl();
    camera.set({ ...next });
  }

  function resetViewport(next: CanvasViewport) {
    takeCameraControl();
    camera.reset({ ...next });
  }

  function animateViewport(next: CanvasViewport) {
    takeCameraControl();
    const from = { ...camera.get() };
    const to = { ...next };
    const startTime = performance.now();
    animating.value = true;
    releaseAnimationHold = camera.hold();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / ANIMATION_MS);
      const eased = easeOutCubic(progress);
      camera.set({
        x: from.x + (to.x - from.x) * eased,
        y: from.y + (to.y - from.y) * eased,
        zoom: from.zoom + (to.zoom - from.zoom) * eased,
      });
      camera.flush();
      if (progress < 1) {
        animationFrameId = requestAnimationFrame(step);
        return;
      }
      stopAnimation();
    };

    animationFrameId = requestAnimationFrame(step);
  }

  function wheel(event: Konva.KonvaEventObject<WheelEvent>) {
    if (isScrollableTarget(event.evt.target)) return;
    event.evt.preventDefault();
    if (!options.navigationEnabled()) return;
    const pointer = event.target.getStage()?.getPointerPosition();
    if (!pointer) return;
    const current = camera.get();
    const delta = normalizedWheelDelta(event.evt, size.height);
    const isZoom = event.evt.ctrlKey || event.evt.metaKey;
    stopAnimation();
    pan.release();
    touchWheelHold(isZoom);
    if (isZoom) {
      camera.set(zoomViewportAt(current, pointer, current.zoom * Math.exp(-delta.y * 0.002)));
      return;
    }
    camera.set({ x: current.x - delta.x, y: current.y - delta.y, zoom: current.zoom });
  }

  onBeforeUnmount(flushViewport);

  /** Releasing the hold lets settlement run on the next quiet frame, keeping it out of the pointerup frame. */
  function endPan(event?: PointerEvent) {
    if (pan.owns(event)) pan.release();
  }

  return {
    animateViewport,
    beginPan: (event: Konva.KonvaEventObject<PointerEvent>, handTool = false) => pan.begin(event, handTool),
    beginViewportGesture,
    camera,
    endPan,
    flushViewport,
    getViewport: camera.get,
    pressSpaceKey,
    movePan: pan.move,
    panViewport,
    panning: computed(
      () => pan.panning.value || wheelPanning.value || externalPanHolds.value > 0 || animating.value,
    ),
    pointerPanning: pan.panning,
    resetViewport,
    setViewport,
    size,
    surface,
    spacePressed,
    wheel,
    zoom,
  };
}
