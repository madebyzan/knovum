import type Konva from "konva";
import { Konva as konvaGlobal } from "konva/lib/Global";
import { onScopeDispose, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import { CanvasRenderLayer } from "../rendering/canvas-render-layer";
import type { CanvasCamera } from "./canvas-camera";

function applyTransform(node: Konva.Stage, value: CanvasViewport) {
  node.position({ x: value.x, y: value.y });
  node.scale({ x: value.zoom, y: value.zoom });
}

function layerHasChildren(layer: Konva.Layer): boolean {
  if (typeof layer.getChildren !== "function") return true;
  const children = layer.getChildren();
  return children ? children.length > 0 : true;
}

/**
 * Applies the live camera to the Konva stage.
 *
 * Konva redraws every layer when a stage attribute changes, one frame after the change. The DOM content
 * overlay follows the camera in the same frame, so a batched redraw would leave the canvases a frame behind
 * the cards. While the camera moves this composable therefore owns the render loop: `autoDrawEnabled`
 * suppresses Konva's own scheduling and each frame draws the layers synchronously, right after the stage
 * transform is written.
 *
 * A pan gesture additionally takes the stage out of hit testing. Konva resolves a hit by reading pixels back
 * from each listening layer's hit canvas on every pointer move, then dispatches enter and leave events that
 * reach product state - work that is pure waste while the pointer is dragging the canvas itself, and that
 * also makes the frame pay a second draw per layer for the hit graph. A non-listening stage short-circuits
 * all of it, while the stage still receives the pointer events the gesture itself needs. Hit graphs are
 * restored and redrawn on settlement, which the gesture holds open until it ends.
 */
export function useCameraStage(
  camera: CanvasCamera,
  stage: MaybeRefOrGetter<Konva.Stage | undefined>,
  panning: MaybeRefOrGetter<boolean>,
) {
  let owningRenderLoop = false;
  let hitSuspended = false;
  const paintedNonEmptyLayers = new WeakSet<Konva.Layer>();

  function drawLayerIfNeeded(layer: Konva.Layer, mode: "scene" | "full") {
    const hasChildren = layerHasChildren(layer);
    if (mode === "scene" && !hasChildren && !paintedNonEmptyLayers.has(layer)) return;
    if (hasChildren) paintedNonEmptyLayers.add(layer);
    else paintedNonEmptyLayers.delete(layer);
    if (mode === "scene") layer.drawScene();
    else layer.draw();
  }

  function engage(node: Konva.Stage) {
    if (!owningRenderLoop) {
      owningRenderLoop = true;
      konvaGlobal.autoDrawEnabled = false;
    }
    if (!hitSuspended && toValue(panning)) {
      hitSuspended = true;
      node.listening(false);
    }
  }

  function release() {
    owningRenderLoop = false;
    konvaGlobal.autoDrawEnabled = true;
    const node = toValue(stage);
    for (const layer of node?.getLayers() ?? []) {
      if (layer instanceof CanvasRenderLayer) layer.setCameraOwned(false);
    }
    if (!hitSuspended) return;
    hitSuspended = false;
    node?.listening(true);
  }

  function drawFrame(value: CanvasViewport) {
    const node = toValue(stage);
    if (!node) return;
    engage(node);
    for (const layer of node.getLayers()) {
      if (layer instanceof CanvasRenderLayer) layer.setCameraOwned(true);
    }
    applyTransform(node, value);
    for (const layer of node.getLayers()) drawLayerIfNeeded(layer, hitSuspended ? "scene" : "full");
  }

  function drawSettled(value: CanvasViewport) {
    release();
    const node = toValue(stage);
    if (!node) return;
    applyTransform(node, value);
    for (const layer of node.getLayers()) drawLayerIfNeeded(layer, "full");
  }

  const stopFrames = camera.observeFrames(drawFrame);
  const stopSettled = camera.observeSettled(drawSettled);
  const stopReset = camera.observeReset(drawSettled);
  watch(
    () => toValue(stage),
    (node) => node && drawSettled(camera.get()),
    { immediate: true },
  );
  onScopeDispose(() => {
    stopFrames();
    stopSettled();
    stopReset();
    release();
  });
}
