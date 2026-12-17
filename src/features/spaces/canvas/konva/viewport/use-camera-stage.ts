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

function refreshStageHitGraphs(node: Konva.Stage) {
  for (const layer of node.getLayers()) {
    if (layer.listening() && layerHasChildren(layer)) layer.drawHit();
  }
}

/**
 * Applies the live camera to the Konva stage and coordinates stage-wide render/hit suspension
 * across both camera motion (pan/zoom) and direct node drag gestures.
 *
 * While either the camera is moving or a node drag is active:
 * - `konvaGlobal.autoDrawEnabled = false` prevents Konva from scheduling redundant async
 *   `batchDraw()` passes on top of our explicit synchronous `drawScene()` frames.
 * - During pan or node drag, `stage.listening(false)` short-circuits Konva's per-pointermove
 *   hit-canvas `getImageData` pixel readbacks and spurious hover event dispatches.
 *
 * Hit graphs are restored cleanly as soon as both gestures settle.
 */
export function useCameraStage(
  camera: CanvasCamera,
  stage: MaybeRefOrGetter<Konva.Stage | undefined>,
  panning: MaybeRefOrGetter<boolean>,
  dragging?: MaybeRefOrGetter<boolean>,
) {
  let cameraOwningRenderLoop = false;
  let dragSuspended = false;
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

  function syncSuspension(node: Konva.Stage | undefined, refreshHitOnRestore: boolean) {
    konvaGlobal.autoDrawEnabled = !(cameraOwningRenderLoop || dragSuspended);
    const shouldSuspendHit = (cameraOwningRenderLoop && Boolean(toValue(panning))) || dragSuspended;
    if (shouldSuspendHit === hitSuspended) return;
    hitSuspended = shouldSuspendHit;
    if (!node) return;
    node.listening(!shouldSuspendHit);
    if (!shouldSuspendHit && refreshHitOnRestore) refreshStageHitGraphs(node);
  }

  function releaseCamera() {
    cameraOwningRenderLoop = false;
    const node = toValue(stage);
    for (const layer of node?.getLayers() ?? []) {
      if (layer instanceof CanvasRenderLayer) layer.setCameraOwned(false);
    }
    syncSuspension(node, false);
  }

  function releaseAll() {
    cameraOwningRenderLoop = false;
    dragSuspended = false;
    const node = toValue(stage);
    for (const layer of node?.getLayers() ?? []) {
      if (layer instanceof CanvasRenderLayer) layer.setCameraOwned(false);
    }
    syncSuspension(node, false);
  }

  function drawFrame(value: CanvasViewport) {
    const node = toValue(stage);
    if (!node) return;
    cameraOwningRenderLoop = true;
    syncSuspension(node, false);
    for (const layer of node.getLayers()) {
      if (layer instanceof CanvasRenderLayer) layer.setCameraOwned(true);
    }
    applyTransform(node, value);
    for (const layer of node.getLayers()) drawLayerIfNeeded(layer, hitSuspended ? "scene" : "full");
  }

  function drawSettled(value: CanvasViewport) {
    releaseCamera();
    const node = toValue(stage);
    if (!node) return;
    applyTransform(node, value);
    for (const layer of node.getLayers()) drawLayerIfNeeded(layer, hitSuspended ? "scene" : "full");
  }

  function drawReset(value: CanvasViewport) {
    releaseAll();
    const node = toValue(stage);
    if (!node) return;
    applyTransform(node, value);
    // Coalesce layer paints via `batchDraw()` so Space switches let child layers swap to the
    // incoming Space before painting once, instead of synchronously painting outgoing Space pixels.
    for (const layer of node.getLayers()) {
      if (layerHasChildren(layer)) paintedNonEmptyLayers.add(layer);
      else paintedNonEmptyLayers.delete(layer);
      if (typeof layer.batchDraw === "function") layer.batchDraw();
      else layer.draw();
    }
  }

  const stopFrames = camera.observeFrames(drawFrame);
  const stopSettled = camera.observeSettled(drawSettled);
  const stopReset = camera.observeReset(drawReset);
  if (dragging !== undefined) {
    watch(
      () => Boolean(toValue(dragging)),
      (active) => {
        dragSuspended = active;
        syncSuspension(toValue(stage), true);
      },
      { flush: "sync" },
    );
  }
  watch(
    () => toValue(stage),
    (node) => node && drawSettled(camera.get()),
    { immediate: true },
  );
  onScopeDispose(() => {
    stopFrames();
    stopSettled();
    stopReset();
    releaseAll();
  });
}
