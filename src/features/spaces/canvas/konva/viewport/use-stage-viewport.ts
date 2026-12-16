import { useElementSize, useTimeoutFn, useWindowSize } from "@vueuse/core";
import type Konva from "konva";
import {
  computed,
  inject,
  onBeforeUnmount,
  onScopeDispose,
  reactive,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from "vue";

import { workspaceLayoutMotionKey } from "../../../../../shared/contracts/workspace-layout-motion";
import { isScrollableTarget } from "../../../../../shared/dom/scrollable-target";
import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import { normalizedWheelDelta, zoomViewportAt } from "../../core/viewport-math";
import { createCameraPan } from "./camera-pan";
import { createCanvasCamera } from "./canvas-camera";
import { useStageSurfaceSize } from "./use-stage-surface-size";
import { useViewportSpaceKey } from "./use-viewport-space-key";

interface StageViewportOptions {
  host: MaybeRefOrGetter<HTMLElement | null>;
  renderingEnabled?: MaybeRefOrGetter<boolean>;
  initialViewport: CanvasViewport;
  navigationEnabled(): boolean;
  /** Receives every projected camera frame, for screen-anchored product surfaces outside the stage. */
  project(viewport: CanvasViewport): void;
  /** Receives the camera once a user gesture stops moving, which persists the viewport. */
  commit(viewport: CanvasViewport): void;
  /** Receives discrete programmatic camera snaps (Space switch / view restore) without persisting. */
  onReset?(viewport: CanvasViewport): void;
}

const ANIMATION_MS = 180;
const WHEEL_HOLD_MS = 120;

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/**
 * Camera ownership for one mounted stage.
 *
 * Gestures write the live camera, which projects itself imperatively once per frame. The only reactive
 * camera value published to the scene tree is the zoom, because zoom changes screen-space chrome metrics;
 * position never re-renders a component.
 *
 * Two extents with two jobs: `size` is the host, which is what fitting, centring and wheel normalization
 * mean by the viewport; `surface` is what is painted and culled, and it is bounded by the window so the
 * host's edges can move without the stage reacting at all.
 */
export function useStageViewport(options: StageViewportOptions) {
  const layoutAnimating = inject(workspaceLayoutMotionKey, undefined);
  const measuredSize = useElementSize(options.host, { width: 1, height: 1 });
  const activeWidth = shallowRef(Math.max(1, measuredSize.width.value));
  const activeHeight = shallowRef(Math.max(1, measuredSize.height.value));
  watch(
    [
      () => measuredSize.width.value,
      () => measuredSize.height.value,
      () => (options.renderingEnabled === undefined ? true : toValue(options.renderingEnabled)),
      () => layoutAnimating?.value ?? false,
    ],
    ([width, height, enabled, animating]) => {
      // Defer host-size resync while shell sidebars are mid-slide so Konva/DOM visibility culling
      // does not re-run 30 times across 100+ nodes during a 280ms sidebar animation.
      if (!enabled || animating) return;
      activeWidth.value = Math.max(1, width);
      activeHeight.value = Math.max(1, height);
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
