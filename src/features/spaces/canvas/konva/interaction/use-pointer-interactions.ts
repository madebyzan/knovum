import { useEventListener } from "@vueuse/core";
import type Konva from "konva";
import { onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { SECTION_DEFAULT_SIZE } from "../../../model/structure/section-metrics";
import { sectionDrawFrame } from "../../../structure/section-draw-candidates";
import type { CanvasPoint, CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasTool } from "../../core/contracts/canvas-tool";
import { canvasPointFromScreen } from "../../core/viewport-math";
import type { useCanvasSelection } from "../selection/use-canvas-selection";
import type { useStageViewport } from "../viewport/use-stage-viewport";
import { createCanvasPointerCapture } from "./canvas-pointer-capture";
import { createPointerNodeDragState, type PointerNodeDragBridge } from "./pointer-node-drag";

interface PointerInteractionOptions {
  activateNode?: (nodeId: string) => void;
  cancelActiveGesture(): boolean;
  hitTestNode?: (point: CanvasPoint) => string | undefined;
  host: MaybeRefOrGetter<HTMLElement | null>;
  isNodeMovable?: (nodeId: string) => boolean;
  isStructureMovable?: (structureNodeId: string) => boolean;
  pointerNodeDrag?: PointerNodeDragBridge;
  selection: ReturnType<typeof useCanvasSelection>;
  viewport: ReturnType<typeof useStageViewport>;
  tool: MaybeRefOrGetter<CanvasTool>;
  createTextNode(kind: "note" | "text", point: CanvasPoint): Promise<void>;
  createSection(frame: CanvasRect): Promise<void>;
  reportError(error: unknown): void;
}

export function usePointerInteractions(options: PointerInteractionOptions) {
  const lastCanvasPoint = shallowRef<CanvasPoint>();
  const pressedCanvasPoint = shallowRef<CanvasPoint>();
  const sectionDraft = shallowRef<CanvasRect>();
  let sectionOrigin: CanvasPoint | undefined;
  let lastHandledDragMoveEvent: PointerEvent | undefined;
  const pointerCapture = createCanvasPointerCapture(() => {
    // Active pointer pans are tracked via window-level pointer events, so a transient WKWebView
    // `lostpointercapture` must never abort an in-flight canvas pan.
    if (!options.viewport.pointerPanning.value) pointerCancel();
  });
  let pressedSelection:
    | { pointerId: number; selectOnly(): void; origin: CanvasPoint; moved: boolean }
    | undefined;
  const nodeDragState = createPointerNodeDragState(options.pointerNodeDrag, options.reportError);
  let creating = false;
  watch(
    options.viewport.pointerPanning,
    (active) => {
      if (!active) pointerCapture.release();
    },
    { flush: "sync" },
  );
  useEventListener(globalThis, "blur", () => pointerCancel());
  const hasActivePointerInteraction = (pointerId: number) =>
    pointerCapture.isCapturing(pointerId) ||
    options.viewport.pointerPanning.value ||
    sectionOrigin !== undefined ||
    pressedSelection?.pointerId === pointerId ||
    nodeDragState.owns(pointerId);
  // Track node drags at window level so pointer moves keep flowing smoothly at 60/120fps even
  // when `useCameraStage` suspends `stage.listening(false)` to eliminate Konva hit-canvas
  // `getImageData` readbacks, or when the pointer briefly leaves the canvas host bounds.
  useEventListener(globalThis, "pointermove", (event: PointerEvent) => {
    if (event === lastHandledDragMoveEvent) return;
    if (!nodeDragState.owns(event.pointerId) || !pointerCapture.accepts(event.pointerId)) return;
    if (options.viewport.pointerPanning.value) return;
    const rect = toValue(options.host)?.getBoundingClientRect();
    if (!rect) return;
    lastHandledDragMoveEvent = event;
    const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const point = canvasPointFromScreen(screen, options.viewport.getViewport());
    lastCanvasPoint.value = point;
    trackPressedSelectionMove(event);
    nodeDragState.move(event.pointerId, { x: event.clientX, y: event.clientY }, point, screen);
  });
  useEventListener(globalThis, "pointerup", (event: PointerEvent) => {
    if (hasActivePointerInteraction(event.pointerId)) pointerUp(event);
  });
  useEventListener(globalThis, "pointercancel", (event: PointerEvent) => {
    if (hasActivePointerInteraction(event.pointerId)) pointerCancel(event);
  });
  onScopeDispose(pointerCapture.release);
  const updatePoint = (event: Konva.KonvaEventObject<PointerEvent>) => {
    const point = event.target.getStage()?.getRelativePointerPosition();
    if (point) lastCanvasPoint.value = point;
  };
  function canArmPointerDrag(event: PointerEvent): boolean {
    return (
      event.button === 0 &&
      toValue(options.tool) === "select" &&
      !options.viewport.spacePressed.value &&
      !options.viewport.pointerPanning.value
    );
  }
  function trySpatialNodePress(event: Konva.KonvaEventObject<PointerEvent>, point: CanvasPoint): boolean {
    const hitNodeId = options.hitTestNode?.(point);
    if (!hitNodeId) return false;
    nodePointerDown(hitNodeId, event);
    return true;
  }
  function pointerDown(event: Konva.KonvaEventObject<PointerEvent>) {
    if (!pointerCapture.accepts(event.evt.pointerId)) {
      if (!event.evt.isPrimary) return;
      pointerCapture.release();
    }
    updatePoint(event);
    const point = lastCanvasPoint.value;
    if (event.target === event.target.getStage() && point && trySpatialNodePress(event, point)) return;
    pressedCanvasPoint.value = point;
    toValue(options.host)?.focus();
    pointerCapture.capture(event.evt);
    if (!beginToolInteraction(event)) options.selection.beginMarquee(event);
  }
  function doubleClick(event: Konva.KonvaEventObject<MouseEvent>) {
    if (event.target !== event.target.getStage() || toValue(options.tool) !== "select") return;
    const point = event.target.getStage()?.getRelativePointerPosition();
    const hitNodeId = point && options.hitTestNode?.(point);
    if (hitNodeId) options.activateNode?.(hitNodeId);
  }
  function trackPressedSelectionMove(event: PointerEvent) {
    if (pressedSelection?.pointerId !== event.pointerId) return;
    const distance = Math.hypot(
      event.clientX - pressedSelection.origin.x,
      event.clientY - pressedSelection.origin.y,
    );
    if (distance >= 3) pressedSelection.moved = true;
  }
  function pointerMove(event: Konva.KonvaEventObject<PointerEvent>) {
    if (!pointerCapture.accepts(event.evt.pointerId)) return;
    if (options.viewport.pointerPanning.value) return options.viewport.movePan(event);
    if (event.evt === lastHandledDragMoveEvent) return;
    updatePoint(event);
    trackPressedSelectionMove(event.evt);
    const point = lastCanvasPoint.value;
    const client = { x: event.evt.clientX, y: event.evt.clientY };
    const screen = event.target.getStage()?.getPointerPosition() ?? undefined;
    if (point && nodeDragState.owns(event.evt.pointerId)) {
      lastHandledDragMoveEvent = event.evt;
      if (nodeDragState.move(event.evt.pointerId, client, point, screen)) return;
    }
    if (sectionOrigin && point) sectionDraft.value = sectionDrawFrame(sectionOrigin, point);
    else options.selection.moveMarquee(event);
  }
  function pointerUp(event?: PointerEvent) {
    if (event && !pointerCapture.accepts(event.pointerId)) return;
    lastHandledDragMoveEvent = undefined;
    nodeDragState.finish(event?.pointerId);
    if (options.viewport.pointerPanning.value) options.viewport.endPan(event);
    else if (sectionOrigin) finishSection();
    else options.selection.endMarquee();
    if (pressedSelection && (!event || pressedSelection.pointerId === event.pointerId)) {
      if (!pressedSelection.moved) pressedSelection.selectOnly();
      pressedSelection = undefined;
    }
    pressedCanvasPoint.value = undefined;
    pointerCapture.release();
  }
  function pointerCancel(event?: PointerEvent) {
    if (event && !pointerCapture.accepts(event.pointerId)) return;
    lastHandledDragMoveEvent = undefined;
    nodeDragState.cancel();
    options.cancelActiveGesture();
    options.viewport.endPan();
    options.selection.cancelMarquee();
    sectionOrigin = undefined;
    sectionDraft.value = undefined;
    pressedSelection = undefined;
    pressedCanvasPoint.value = undefined;
    pointerCapture.release();
  }
  function nodePointerDown(nodeId: string, event: Konva.KonvaEventObject<PointerEvent>) {
    const structureId = options.selection.structureSelectionForNode(nodeId);
    if (structureId) return structurePointerDown(structureId, event);
    targetPointerDown(
      event,
      options.selection.nodeIds.value.has(nodeId),
      () => options.selection.selectNode(nodeId, event.evt),
      () => options.selection.setNodeIds([nodeId]),
    );
    const point = lastCanvasPoint.value;
    if (point && canArmPointerDrag(event.evt) && options.isNodeMovable?.(nodeId)) {
      nodeDragState.arm(
        event.evt.pointerId,
        { kind: "node", id: nodeId },
        { x: event.evt.clientX, y: event.evt.clientY },
        point,
      );
    }
  }
  function structurePointerDown(structureNodeId: string, event: Konva.KonvaEventObject<PointerEvent>) {
    targetPointerDown(
      event,
      options.selection.structureNodeIds.value.has(structureNodeId),
      () => options.selection.selectStructureNode(structureNodeId, event.evt),
      () => options.selection.setStructureNodeIds([structureNodeId]),
    );
    // Preserve Konva's native drag handles for group rotate/scale and section corner resize.
    if (event.target.draggable()) return;
    const point = lastCanvasPoint.value;
    if (point && canArmPointerDrag(event.evt) && options.isStructureMovable?.(structureNodeId)) {
      nodeDragState.arm(
        event.evt.pointerId,
        { kind: "structure", id: structureNodeId },
        { x: event.evt.clientX, y: event.evt.clientY },
        point,
      );
    }
  }
  function targetPointerDown(
    event: Konva.KonvaEventObject<PointerEvent>,
    selected: boolean,
    select: () => void,
    selectOnly: () => void,
  ) {
    event.cancelBubble = true;
    if (!pointerCapture.accepts(event.evt.pointerId)) return;
    updatePoint(event);
    pressedCanvasPoint.value = lastCanvasPoint.value;
    toValue(options.host)?.focus();
    pointerCapture.capture(event.evt);
    if (beginToolInteraction(event)) return;
    const additive = event.evt.metaKey || event.evt.ctrlKey || event.evt.shiftKey;
    pressedSelection =
      !additive && selected && event.evt.button === 0
        ? {
            pointerId: event.evt.pointerId,
            selectOnly,
            origin: { x: event.evt.clientX, y: event.evt.clientY },
            moved: false,
          }
        : undefined;
    select();
  }
  function beginToolInteraction(event: Konva.KonvaEventObject<PointerEvent>) {
    const tool = toValue(options.tool);
    if (options.viewport.beginPan(event, tool === "pan")) return true;
    if (tool === "pan" || options.viewport.spacePressed.value) return true;
    if (event.evt.button !== 0 || tool === "select") return false;
    const point = lastCanvasPoint.value;
    if (!point || creating) return true;
    if (tool === "section") beginSection(point);
    else runCreation(() => options.createTextNode(tool, point));
    return true;
  }
  function beginSection(point: CanvasPoint) {
    sectionOrigin = { ...point };
    sectionDraft.value = { ...point, ...SECTION_DEFAULT_SIZE };
  }
  function runCreation(operation: () => Promise<void>) {
    creating = true;
    void operation()
      .catch(options.reportError)
      .finally(() => {
        creating = false;
      });
  }
  function finishSection() {
    const frame = sectionDraft.value;
    sectionOrigin = undefined;
    sectionDraft.value = undefined;
    if (!frame || creating) return;
    runCreation(() => options.createSection(frame));
  }
  return {
    doubleClick,
    lastCanvasPoint,
    pressedCanvasPoint,
    nodePointerDown,
    pointerCancel,
    pointerDown,
    pointerMove,
    pointerUp,
    sectionDraft,
    structurePointerDown,
    markSelectionDragged: () => {
      if (pressedSelection) pressedSelection.moved = true;
    },
  };
}
