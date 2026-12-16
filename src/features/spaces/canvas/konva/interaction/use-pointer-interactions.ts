import { useEventListener } from "@vueuse/core";
import type Konva from "konva";
import { onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasPoint, CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasTool } from "../../core/contracts/canvas-tool";
import { canvasPointFromScreen } from "../../core/viewport-math";
import type { useCanvasSelection } from "../selection/use-canvas-selection";
import type { useStageViewport } from "../viewport/use-stage-viewport";
import { createCanvasCreationSession } from "./canvas-creation-session";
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

interface PressedSelection {
  pointerId: number;
  selectOnly(): void;
  origin: CanvasPoint;
  moved: boolean;
}

export function usePointerInteractions(options: PointerInteractionOptions) {
  const lastCanvasPoint = shallowRef<CanvasPoint>();
  const pressedCanvasPoint = shallowRef<CanvasPoint>();
  const creation = createCanvasCreationSession(options);
  let lastHandledDragMoveEvent: PointerEvent | undefined;
  let dragHostOrigin: { left: number; top: number } | undefined;
  const pointerCapture = createCanvasPointerCapture(() => {
    if (!options.viewport.pointerPanning.value) pointerCancel();
  });
  let pressedSelection: PressedSelection | undefined;
  const nodeDragState = createPointerNodeDragState(options.pointerNodeDrag, options.reportError);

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
    creation.isDrawingSection() ||
    pressedSelection?.pointerId === pointerId ||
    nodeDragState.owns(pointerId);

  useEventListener(globalThis, "pointermove", (event: PointerEvent) => {
    if (event === lastHandledDragMoveEvent) return;
    if (!nodeDragState.owns(event.pointerId) || !pointerCapture.accepts(event.pointerId)) return;
    if (options.viewport.pointerPanning.value) return;
    const origin =
      dragHostOrigin ??
      (() => {
        const rect = toValue(options.host)?.getBoundingClientRect();
        if (!rect) return undefined;
        dragHostOrigin = { left: rect.left, top: rect.top };
        return dragHostOrigin;
      })();
    if (!origin) return;
    lastHandledDragMoveEvent = event;
    const screen = { x: event.clientX - origin.left, y: event.clientY - origin.top };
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

  function armPointerDrag(
    event: PointerEvent,
    target: { kind: "node" | "structure"; id: string },
    movable: boolean,
  ) {
    const point = lastCanvasPoint.value;
    if (!point || !movable || event.button !== 0 || toValue(options.tool) !== "select") return;
    if (options.viewport.spacePressed.value || options.viewport.pointerPanning.value) return;
    const rect = toValue(options.host)?.getBoundingClientRect();
    dragHostOrigin = rect ? { left: rect.left, top: rect.top } : undefined;
    nodeDragState.arm(event.pointerId, target, { x: event.clientX, y: event.clientY }, point);
  }

  function pointerDown(event: Konva.KonvaEventObject<PointerEvent>) {
    if (!pointerCapture.accepts(event.evt.pointerId)) {
      if (!event.evt.isPrimary) return;
      pointerCapture.release();
    }
    updatePoint(event);
    const point = lastCanvasPoint.value;
    if (event.target === event.target.getStage() && point) {
      const hitNodeId = options.hitTestNode?.(point);
      if (hitNodeId) return nodePointerDown(hitNodeId, event);
    }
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
    const dx = event.clientX - pressedSelection.origin.x;
    const dy = event.clientY - pressedSelection.origin.y;
    if (Math.hypot(dx, dy) >= 3) pressedSelection.moved = true;
  }

  function tryMoveNodeDrag(event: Konva.KonvaEventObject<PointerEvent>, point: CanvasPoint) {
    if (!nodeDragState.owns(event.evt.pointerId)) return false;
    lastHandledDragMoveEvent = event.evt;
    const client = { x: event.evt.clientX, y: event.evt.clientY };
    const screen = event.target.getStage()?.getPointerPosition() ?? undefined;
    return nodeDragState.move(event.evt.pointerId, client, point, screen);
  }

  function pointerMove(event: Konva.KonvaEventObject<PointerEvent>) {
    if (!pointerCapture.accepts(event.evt.pointerId)) return;
    if (options.viewport.pointerPanning.value) return options.viewport.movePan(event);
    if (event.evt === lastHandledDragMoveEvent) return;
    updatePoint(event);
    trackPressedSelectionMove(event.evt);
    const point = lastCanvasPoint.value;
    if (point && tryMoveNodeDrag(event, point)) return;
    if (!point || !creation.updateSection(point)) options.selection.moveMarquee(event);
  }

  function finishPointerSession() {
    lastHandledDragMoveEvent = undefined;
    dragHostOrigin = undefined;
    pressedCanvasPoint.value = undefined;
    pointerCapture.release();
  }

  function pointerUp(event?: PointerEvent) {
    if (event && !pointerCapture.accepts(event.pointerId)) return;
    nodeDragState.finish(event?.pointerId);
    if (options.viewport.pointerPanning.value) options.viewport.endPan(event);
    else if (creation.isDrawingSection()) creation.finishSection();
    else options.selection.endMarquee();
    if (pressedSelection && (!event || pressedSelection.pointerId === event.pointerId)) {
      if (!pressedSelection.moved) pressedSelection.selectOnly();
      pressedSelection = undefined;
    }
    finishPointerSession();
  }

  function pointerCancel(event?: PointerEvent) {
    if (event && !pointerCapture.accepts(event.pointerId)) return;
    nodeDragState.cancel();
    options.cancelActiveGesture();
    options.viewport.endPan();
    options.selection.cancelMarquee();
    creation.cancelSection();
    pressedSelection = undefined;
    finishPointerSession();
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
    armPointerDrag(event.evt, { kind: "node", id: nodeId }, Boolean(options.isNodeMovable?.(nodeId)));
  }

  function structurePointerDown(structureNodeId: string, event: Konva.KonvaEventObject<PointerEvent>) {
    targetPointerDown(
      event,
      options.selection.structureNodeIds.value.has(structureNodeId),
      () => options.selection.selectStructureNode(structureNodeId, event.evt),
      () => options.selection.setStructureNodeIds([structureNodeId]),
    );
    if (event.target.draggable()) return;
    const movable = Boolean(options.isStructureMovable?.(structureNodeId));
    armPointerDrag(event.evt, { kind: "structure", id: structureNodeId }, movable);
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
    const origin = { x: event.evt.clientX, y: event.evt.clientY };
    pressedSelection =
      !additive && selected && event.evt.button === 0
        ? { pointerId: event.evt.pointerId, selectOnly, origin, moved: false }
        : undefined;
    select();
  }

  function beginToolInteraction(event: Konva.KonvaEventObject<PointerEvent>) {
    const tool = toValue(options.tool);
    if (options.viewport.beginPan(event, tool === "pan")) return true;
    if (tool === "pan" || options.viewport.spacePressed.value) return true;
    if (event.evt.button !== 0 || tool === "select") return false;
    const point = lastCanvasPoint.value;
    if (!point || creation.isCreating()) return true;
    if (tool === "section") creation.beginSection(point);
    else creation.createTextAt(tool, point);
    return true;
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
    sectionDraft: creation.sectionDraft,
    structurePointerDown,
    markSelectionDragged: () => {
      if (pressedSelection) pressedSelection.moved = true;
    },
  };
}
