import { useEventListener, useRafFn, useResizeObserver } from "@vueuse/core";
import { onBeforeUnmount, reactive, watch, type ComputedRef, type Ref, type WatchSource } from "vue";

export interface WebviewSlotBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface WebviewHostOptions {
  readonly viewportRef: Ref<HTMLElement | null>;
  readonly observeTargets?: readonly (Ref<HTMLElement | null> | (() => HTMLElement | null))[];
  readonly shouldShow: ComputedRef<boolean>;
  readonly geometryTransitioning?: ComputedRef<boolean>;
  readonly stateTriggers?: readonly WatchSource<unknown>[];
  readonly layoutTriggers?: readonly WatchSource<unknown>[];
  readonly onSync: (bounds: WebviewSlotBounds, isStale: () => boolean) => Promise<void>;
  readonly onHide: (isStale: () => boolean) => Promise<void>;
  readonly onDispose?: () => Promise<void> | void;
  readonly onError?: (error: unknown, isStale: () => boolean) => Promise<void> | void;
}

const MIN_SLOT_DIMENSION_PX = 20;

/**
 * Synchronizes a DOM slot element with a child desktop webview over a coalesced IPC queue.
 * Prevents show/hide/bounds race conditions across resize observers, transitions, and modal toggles,
 * while collapsing rapid resize bursts so native bounds track the latest layout without lag.
 */
export function useWebviewHost(options: WebviewHostOptions) {
  const { viewportRef, shouldShow, geometryTransitioning } = options;
  const measuredViewport = reactive({ width: 0, height: 0 });

  let syncToken = 0;
  let ipcInFlight = false;
  let pendingTask: (() => Promise<void>) | null = null;
  let lastDispatchedBoundsKey = "";

  function runLatestIpc(task: () => Promise<void>): Promise<void> {
    if (ipcInFlight) {
      pendingTask = task;
      return Promise.resolve();
    }
    ipcInFlight = true;
    return (async () => {
      let current: (() => Promise<void>) | null = task;
      while (current) {
        const nextTask = current;
        current = null;
        try {
          await nextTask();
        } catch {
          // Handled inside individual tasks.
        }
        if (pendingTask) {
          current = pendingTask;
          pendingTask = null;
        }
      }
      ipcInFlight = false;
    })();
  }

  function readViewportBounds(): WebviewSlotBounds | undefined {
    const rect = viewportRef.value?.getBoundingClientRect();
    if (!rect || rect.width < MIN_SLOT_DIMENSION_PX || rect.height < MIN_SLOT_DIMENSION_PX) return undefined;
    // Use ceil on left/top and floor on right/bottom so the native child webview stays strictly
    // inside the DOM slot and never bleeds 1px over adjacent borders or split sashes.
    const x = Math.ceil(rect.left);
    const y = Math.ceil(rect.top);
    const bounds: WebviewSlotBounds = {
      x,
      y,
      width: Math.max(1, Math.floor(rect.right) - x),
      height: Math.max(1, Math.floor(rect.bottom) - y),
    };
    measuredViewport.width = bounds.width;
    measuredViewport.height = bounds.height;
    return bounds;
  }

  function hide(): Promise<void> {
    lastDispatchedBoundsKey = "";
    const token = ++syncToken;
    const isStale = () => token !== syncToken;
    return runLatestIpc(async () => {
      if (isStale()) return;
      await options.onHide(isStale);
    });
  }

  function sync(force = true): Promise<void> {
    const bounds = shouldShow.value ? readViewportBounds() : undefined;
    if (!bounds) return hide();
    const boundsKey = `${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;
    if (!force && boundsKey === lastDispatchedBoundsKey) return Promise.resolve();
    lastDispatchedBoundsKey = boundsKey;
    const token = ++syncToken;
    const isStale = () => token !== syncToken;
    return runLatestIpc(async () => {
      if (isStale()) return;
      try {
        await options.onSync(bounds, isStale);
      } catch (caught) {
        await options.onError?.(caught, isStale);
      }
    });
  }

  const singleFrameSync = useRafFn(() => void sync(false), { immediate: false, once: true });
  const continuousGeometrySync = useRafFn(
    () => {
      if (shouldShow.value) void sync(false);
    },
    { immediate: false },
  );

  function scheduleBoundsSync() {
    if (shouldShow.value) singleFrameSync.resume();
  }

  useResizeObserver(viewportRef, scheduleBoundsSync);
  for (const target of options.observeTargets ?? []) {
    useResizeObserver(target, scheduleBoundsSync);
  }
  useEventListener(globalThis, "resize", scheduleBoundsSync);

  if (geometryTransitioning) {
    watch(
      [geometryTransitioning, shouldShow],
      ([transitioning, visible]) => {
        if (transitioning && visible) {
          continuousGeometrySync.resume();
        } else {
          continuousGeometrySync.pause();
          if (visible) scheduleBoundsSync();
        }
      },
      { immediate: true },
    );
  }

  watch(
    [viewportRef, shouldShow, ...(options.stateTriggers ?? [])],
    ([slot, visible]) => {
      if (!visible) {
        void hide();
        return;
      }
      if (slot) void sync(true);
    },
    { immediate: true, flush: "post" },
  );

  if (options.layoutTriggers?.length) {
    watch(options.layoutTriggers, () => scheduleBoundsSync(), { flush: "post" });
  }

  onBeforeUnmount(() => {
    continuousGeometrySync.pause();
    singleFrameSync.pause();
    if (options.onDispose) {
      syncToken += 1;
      void runLatestIpc(async () => {
        await options.onDispose?.();
      });
      return;
    }
    void hide();
  });

  return { measuredViewport, sync, hide };
}
