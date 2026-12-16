import { useRafFn } from "@vueuse/core";
import { onScopeDispose, type Reactive } from "vue";

import type { CanvasPoint, CanvasViewport } from "../../core/contracts/canvas-editor-port";
import { edgeAutoPanVelocity } from "./edge-auto-pan";

interface EdgeAutoPanOptions {
  beginGesture?(): () => void;
  flushViewport?(): void;
  onPan(change: { canvasDelta: CanvasPoint; screenPoint: CanvasPoint }): void;
  setViewport(viewport: CanvasViewport): void;
  size: Reactive<{ width: number; height: number }>;
  viewport(): CanvasViewport;
}

export function useCanvasEdgeAutoPan(options: EdgeAutoPanOptions) {
  let pointer: CanvasPoint | undefined;
  let previousTime: number | undefined;
  let releaseGesture: (() => void) | undefined;

  function endGesture() {
    const release = releaseGesture;
    releaseGesture = undefined;
    release?.();
  }

  const autoPanRaf = useRafFn(
    ({ timestamp }) => {
      if (!pointer) {
        autoPanRaf.pause();
        endGesture();
        return;
      }
      const velocity = edgeAutoPanVelocity(pointer, options.size);
      const elapsedSeconds = Math.min(32, previousTime === undefined ? 16 : timestamp - previousTime) / 1000;
      previousTime = timestamp;
      if (velocity.x === 0 && velocity.y === 0) {
        autoPanRaf.pause();
        previousTime = undefined;
        endGesture();
        return;
      }
      releaseGesture ??= options.beginGesture?.();
      const screenDelta = { x: velocity.x * elapsedSeconds, y: velocity.y * elapsedSeconds };
      const viewport = options.viewport();
      options.setViewport({ ...viewport, x: viewport.x - screenDelta.x, y: viewport.y - screenDelta.y });
      options.flushViewport?.();
      options.onPan({
        canvasDelta: { x: screenDelta.x / viewport.zoom, y: screenDelta.y / viewport.zoom },
        screenPoint: pointer,
      });
    },
    { immediate: false },
  );

  function update(next: CanvasPoint) {
    pointer = next;
    const velocity = edgeAutoPanVelocity(next, options.size);
    if (velocity.x === 0 && velocity.y === 0) {
      autoPanRaf.pause();
      previousTime = undefined;
      endGesture();
      return;
    }
    releaseGesture ??= options.beginGesture?.();
    autoPanRaf.resume();
  }

  function stop() {
    pointer = undefined;
    previousTime = undefined;
    autoPanRaf.pause();
    endGesture();
  }

  onScopeDispose(stop);

  return { stop, update };
}
