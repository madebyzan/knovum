export interface OverviewBakeContinuation {
  readonly hasPendingFrame: boolean;
  schedule(): void;
  cancel(): void;
  dispose(): void;
}

export function createOverviewBakeContinuation(options: {
  isPaused: () => boolean;
  onPausedDirty: () => void;
  onContinue: () => void;
}): OverviewBakeContinuation {
  let disposed = false;
  let frameId: number | undefined;

  function cancel() {
    if (frameId === undefined) return;
    cancelAnimationFrame(frameId);
    frameId = undefined;
  }

  function schedule() {
    if (disposed || options.isPaused() || frameId !== undefined) return;
    frameId = requestAnimationFrame(() => {
      frameId = undefined;
      if (disposed) return;
      if (options.isPaused()) {
        options.onPausedDirty();
        return;
      }
      options.onContinue();
    });
  }

  function dispose() {
    disposed = true;
    cancel();
  }

  return {
    get hasPendingFrame() {
      return frameId !== undefined;
    },
    schedule,
    cancel,
    dispose,
  };
}
