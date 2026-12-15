import type Konva from "konva";
import { computed, onScopeDispose, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import type { CanvasPoint, CanvasViewport } from "../../core/contracts/canvas-editor-port";
import type { CanvasCamera } from "./canvas-camera";

interface CameraPanOptions {
  /** Stops a running camera animation when a gesture takes over. */
  abortAnimation(): void;
  camera: CanvasCamera;
  navigationEnabled(): boolean;
  spacePressed: MaybeRefOrGetter<boolean>;
}

interface CameraPanSession {
  originClient: CanvasPoint;
  originStage: CanvasPoint | undefined;
  lastClientX: number;
  lastClientY: number;
  pointerId: number;
  releaseCamera(): void;
  viewport: CanvasViewport;
}

function panButtonPressed(event: PointerEvent, handTool: boolean, spacePressed: boolean) {
  if (event.button === 1) return true;
  return event.button === 0 && (handTool || spacePressed);
}

function hasClientPoint(event: PointerEvent): boolean {
  return Number.isFinite(event.clientX) && Number.isFinite(event.clientY);
}

/**
 * Pointer panning backed by synchronous window-level `clientX/clientY` tracking so dragging over
 * floating chrome, across viewport edges, or through spurious WKWebView `lostpointercapture`
 * events can never stall or drop the active pan gesture.
 */
export function createCameraPan(options: CameraPanOptions) {
  const session = shallowRef<CameraPanSession>();
  let listeningWindow = false;

  function applyDelta(dx: number, dy: number, active: CameraPanSession) {
    options.camera.set({
      x: active.viewport.x + dx,
      y: active.viewport.y + dy,
      zoom: active.viewport.zoom,
    });
  }

  function applyClientPoint(clientX: number, clientY: number, active: CameraPanSession) {
    if (clientX === active.lastClientX && clientY === active.lastClientY) return;
    active.lastClientX = clientX;
    active.lastClientY = clientY;
    applyDelta(clientX - active.originClient.x, clientY - active.originClient.y, active);
  }

  function detachWindowMove() {
    if (!listeningWindow) return;
    listeningWindow = false;
    globalThis.removeEventListener("pointermove", moveClient);
  }

  function release() {
    detachWindowMove();
    session.value?.releaseCamera();
    session.value = undefined;
  }

  function moveClient(event: PointerEvent) {
    const active = session.value;
    if (!active || event.pointerId !== active.pointerId) return;
    if (event.isTrusted && event.buttons === 0) {
      release();
      return;
    }
    if (hasClientPoint(event)) applyClientPoint(event.clientX, event.clientY, active);
  }

  function attachWindowMove() {
    if (listeningWindow) return;
    listeningWindow = true;
    globalThis.addEventListener("pointermove", moveClient, { passive: true });
  }

  function begin(event: Konva.KonvaEventObject<PointerEvent>, handTool: boolean) {
    if (!options.navigationEnabled()) return false;
    if (!panButtonPressed(event.evt, handTool, toValue(options.spacePressed))) return false;
    if (session.value) release();
    const originStage = event.target.getStage()?.getPointerPosition() ?? undefined;
    if (!originStage && !hasClientPoint(event.evt)) return false;
    event.evt.preventDefault();
    options.abortAnimation();
    const originClient = hasClientPoint(event.evt)
      ? { x: event.evt.clientX, y: event.evt.clientY }
      : { x: originStage!.x, y: originStage!.y };
    session.value = {
      originClient,
      originStage,
      lastClientX: originClient.x,
      lastClientY: originClient.y,
      pointerId: event.evt.pointerId,
      releaseCamera: options.camera.hold(),
      viewport: options.camera.get(),
    };
    attachWindowMove();
    return true;
  }

  function move(event: Konva.KonvaEventObject<PointerEvent>) {
    const active = session.value;
    if (!active || event.evt.pointerId !== active.pointerId) return;
    if (hasClientPoint(event.evt)) {
      applyClientPoint(event.evt.clientX, event.evt.clientY, active);
      return;
    }
    const pointer = event.target.getStage()?.getPointerPosition();
    if (!pointer || !active.originStage) return;
    applyDelta(pointer.x - active.originStage.x, pointer.y - active.originStage.y, active);
  }

  function owns(event: PointerEvent | undefined) {
    return Boolean(session.value) && (!event || event.pointerId === session.value?.pointerId);
  }

  onScopeDispose(release);

  return {
    begin,
    move,
    owns,
    panning: computed(() => session.value !== undefined),
    release,
  };
}
