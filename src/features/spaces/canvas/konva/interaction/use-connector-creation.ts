import type Konva from "konva";
import { computed, onScopeDispose, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import type { CanvasHostEvents } from "../../core/contracts/canvas-editor";
import { canvasPointFromScreen } from "../../core/viewport-math";
import type { CanvasScene } from "../scene/canvas-scene";
import type { useStageViewport } from "../viewport/use-stage-viewport";
import { ConnectorGestureController, type CanvasConnectorDraft } from "./connector-gesture-controller";
import { createConnectorTargetIndex } from "./connector-target-index";
import { useCanvasEdgeAutoPan } from "./use-canvas-edge-auto-pan";
import type { usePointerInteractions } from "./use-pointer-interactions";

interface ConnectorCreationOptions {
  createRelation: CanvasHostEvents["onCreateRelation"];
  reportError(error: unknown): void;
  pointer: ReturnType<typeof usePointerInteractions>;
  scene: MaybeRefOrGetter<CanvasScene>;
  viewport: ReturnType<typeof useStageViewport>;
}

export function useConnectorCreation(options: ConnectorCreationOptions) {
  const draft = shallowRef<CanvasConnectorDraft>();
  const targetIndex = computed(() =>
    createConnectorTargetIndex(
      toValue(options.scene)
        .nodes.filter(({ interaction }) => interaction.connectable)
        .map(({ layout }) => layout),
    ),
  );
  const controller = new ConnectorGestureController(
    () => targetIndex.value,
    (value) => (draft.value = value),
    () => options.viewport.getViewport().zoom,
  );
  const autoPan = useCanvasEdgeAutoPan({
    beginGesture: options.viewport.beginViewportGesture,
    flushViewport: options.viewport.camera.flush,
    onPan: ({ screenPoint }) =>
      controller.move(canvasPointFromScreen(screenPoint, options.viewport.getViewport())),
    setViewport: options.viewport.panViewport,
    size: options.viewport.size,
    viewport: options.viewport.getViewport,
  });

  function pointerMove(event: Konva.KonvaEventObject<PointerEvent>) {
    if (!controller.active) {
      options.pointer.pointerMove(event);
      return;
    }
    const stage = event.target.getStage();
    const point = stage?.getRelativePointerPosition();
    const screenPoint = stage?.getPointerPosition();
    if (!point || !controller.move(point)) options.pointer.pointerMove(event);
    else if (screenPoint) autoPan.update(screenPoint);
  }

  function pointerUp(event: Konva.KonvaEventObject<PointerEvent>) {
    const point = event.target.getStage()?.getRelativePointerPosition();
    if (point && controller.active) {
      finish(point);
      return;
    }
    options.pointer.pointerUp(event.evt);
  }

  function detachGlobalRelease() {
    globalThis.removeEventListener("pointerup", cancel);
    globalThis.removeEventListener("pointercancel", cancel);
    globalThis.removeEventListener("blur", cancel);
  }

  function attachGlobalRelease() {
    globalThis.addEventListener("pointerup", cancel);
    globalThis.addEventListener("pointercancel", cancel);
    globalThis.addEventListener("blur", cancel);
  }

  function cancel() {
    detachGlobalRelease();
    autoPan.stop();
    controller.cancel();
  }

  function finish(point: { x: number; y: number }) {
    detachGlobalRelease();
    autoPan.stop();
    const connector = controller.finish(point);
    if (connector) {
      void options.createRelation(connector.sourceNodeId, connector.targetNodeId).catch(options.reportError);
    }
  }

  onScopeDispose(detachGlobalRelease);

  return {
    begin: (nodeId: string, side: Parameters<ConnectorGestureController["begin"]>[1]) => {
      controller.begin(nodeId, side);
      attachGlobalRelease();
    },
    cancel,
    draft,
    pointerMove,
    pointerUp,
  };
}
