import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import { sameCanvasViewport } from "../document/canvas-document-mutations";

type CanvasCameraObserver = (camera: CanvasViewport) => void;

/**
 * Live camera of a mounted canvas surface.
 *
 * The camera is deliberately outside Vue reactivity: a pan or zoom gesture changes it many times per
 * second, and every consumer that must follow it at that rate paints imperatively from `observeFrames`.
 * Reactive consumers use the settled value instead, so moving the camera never re-renders the scene tree.
 *
 * Discrete programmatic snaps (such as switching Spaces or loading a persisted viewport) use `reset()`
 * and notify `observeReset` rather than `observeFrames`, so gesture-only locks (`cameraOwned`,
 * `autoDrawEnabled = false`, `useContentAdmission` moving freeze) are released rather than engaged.
 */
export interface CanvasCamera {
  get(): CanvasViewport;
  set(camera: CanvasViewport): void;
  /**
   * Synchronously snaps the camera to a restored viewport (e.g. Space switch or persisted view load)
   * and notifies reset observers immediately without engaging gesture locks or triggering persistence.
   */
  reset(camera: CanvasViewport): void;
  /** Projects a pending change and reports settlement immediately instead of waiting for the next frame. */
  settle(): void;
  /**
   * Projects a pending change in the current frame.
   *
   * For geometry that must not lag the layout that caused it: a write that waited for the next frame would be
   * visible as jitter against the layout it is compensating for.
   */
  flush(): void;
  /**
   * Holds settlement open until the returned release is called.
   *
   * Settlement is the expensive edge: it hands drawing back to the vendor, redraws every layer including
   * the hit graph, and lets the document adopt the camera. Without a hold, a pointer that rests for a
   * single frame - which a human hand does constantly mid-gesture - would pay all of that and then take it
   * back on the next move. A gesture therefore holds the camera from start to release.
   */
  hold(): () => void;
  /** Called once per animation frame while the camera moves during a gesture or animation. */
  observeFrames(observer: CanvasCameraObserver): () => void;
  /** Called on the first frame after a gesture or animation stops moving. */
  observeSettled(observer: CanvasCameraObserver): () => void;
  /** Called synchronously when `reset()` snaps the camera to a new Space or restored viewport. */
  observeReset(observer: CanvasCameraObserver): () => void;
  dispose(): void;
}

export function createCanvasCamera(initial: CanvasViewport): CanvasCamera {
  const frameObservers = new Set<CanvasCameraObserver>();
  const settledObservers = new Set<CanvasCameraObserver>();
  const resetObservers = new Set<CanvasCameraObserver>();
  const holders = new Set<symbol>();
  let current = initial;
  let projected = initial;
  let movedSinceSettlement = false;
  let projectionFrame: number | undefined;
  let settlementFrame: number | undefined;

  function cancelSettlement() {
    if (settlementFrame === undefined) return;
    cancelAnimationFrame(settlementFrame);
    settlementFrame = undefined;
  }

  function emitFrame() {
    if (projected === current) return;
    projected = current;
    movedSinceSettlement = true;
    for (const observer of frameObservers) observer(current);
  }

  function project() {
    projectionFrame = undefined;
    emitFrame();
    settlementFrame = requestAnimationFrame(reportSettlement);
  }

  function reportSettlement() {
    settlementFrame = undefined;
    if (holders.size > 0 || !movedSinceSettlement) return;
    movedSinceSettlement = false;
    for (const observer of settledObservers) observer(current);
  }

  function releaseHold() {
    if (holders.size > 0 || !movedSinceSettlement) return;
    if (projectionFrame !== undefined || settlementFrame !== undefined) return;
    settlementFrame = requestAnimationFrame(reportSettlement);
  }

  return {
    get: () => current,
    set(camera) {
      if (sameCanvasViewport(current, camera)) return;
      current = camera;
      cancelSettlement();
      if (projectionFrame === undefined) projectionFrame = requestAnimationFrame(project);
    },
    reset(camera) {
      if (projectionFrame !== undefined) cancelAnimationFrame(projectionFrame);
      projectionFrame = undefined;
      cancelSettlement();
      holders.clear();
      movedSinceSettlement = false;
      current = camera;
      projected = camera;
      for (const observer of resetObservers) observer(current);
    },
    settle() {
      if (projectionFrame !== undefined) cancelAnimationFrame(projectionFrame);
      projectionFrame = undefined;
      cancelSettlement();
      holders.clear();
      emitFrame();
      reportSettlement();
    },
    flush() {
      if (projectionFrame === undefined) return;
      cancelAnimationFrame(projectionFrame);
      project();
    },
    hold() {
      const token = Symbol("canvas-camera-hold");
      holders.add(token);
      return () => {
        if (!holders.delete(token)) return;
        releaseHold();
      };
    },
    observeFrames(observer) {
      frameObservers.add(observer);
      return () => frameObservers.delete(observer);
    },
    observeSettled(observer) {
      settledObservers.add(observer);
      return () => settledObservers.delete(observer);
    },
    observeReset(observer) {
      resetObservers.add(observer);
      return () => resetObservers.delete(observer);
    },
    dispose() {
      if (projectionFrame !== undefined) cancelAnimationFrame(projectionFrame);
      projectionFrame = undefined;
      cancelSettlement();
      holders.clear();
      frameObservers.clear();
      settledObservers.clear();
      resetObservers.clear();
    },
  };
}
