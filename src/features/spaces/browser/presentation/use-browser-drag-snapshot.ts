import { onScopeDispose, shallowRef, watch, type ComputedRef, type Ref } from "vue";

import { captureSpaceBrowserSnapshot } from "../browser-runtime-bridge";
import type { SpaceBrowserTab } from "../use-space-browser";

export interface BrowserDragSnapshot {
  readonly url: string;
  readonly width: number;
  readonly height: number;
}

interface BrowserDragSnapshotOptions {
  readonly viewportRef: Ref<HTMLElement | null>;
  readonly currentTab: ComputedRef<SpaceBrowserTab | undefined>;
  readonly stageInteractive: ComputedRef<boolean>;
  readonly geometryTransitioning: ComputedRef<boolean>;
}

const REVEAL_CLEANUP_DELAY_MS = 140;

async function decodeImage(url: string): Promise<void> {
  if (typeof Image === "undefined") return;
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => undefined);
}

/**
 * Captures a 1:1 native viewport snapshot when a sidebar sash drag starts and temporarily hides
 * the child WKWebView behind it so resizing runs on the main GPU compositor at 60/120fps without
 * cross-process overhang, blank gaps, or macOS cursor theft.
 */
export function useBrowserDragSnapshot(options: BrowserDragSnapshotOptions) {
  const dragSnapshot = shallowRef<BrowserDragSnapshot | null>(null);
  const dragFrozen = shallowRef(false);

  let captureSeq = 0;
  let clearTimer: ReturnType<typeof setTimeout> | undefined;

  function cancelClearTimer() {
    if (clearTimer !== undefined) {
      clearTimeout(clearTimer);
      clearTimer = undefined;
    }
  }

  function resetSnapshot() {
    captureSeq += 1;
    cancelClearTimer();
    dragFrozen.value = false;
    dragSnapshot.value = null;
  }

  function releaseDragFreeze() {
    captureSeq += 1;
    dragFrozen.value = false;
    if (!dragSnapshot.value) return;
    clearTimer = setTimeout(() => {
      clearTimer = undefined;
      dragSnapshot.value = null;
    }, REVEAL_CLEANUP_DELAY_MS);
  }

  function isCaptureStillValid(tabId: string, seq: number): boolean {
    return (
      seq === captureSeq &&
      options.geometryTransitioning.value &&
      options.currentTab.value?.id === tabId
    );
  }

  async function captureFrozenSnapshot(tabId: string, width: number, height: number, seq: number) {
    try {
      const url = await captureSpaceBrowserSnapshot(tabId);
      if (!url || !isCaptureStillValid(tabId, seq)) return;
      await decodeImage(url);
      if (!isCaptureStillValid(tabId, seq)) return;
      dragSnapshot.value = { url, width, height };
      dragFrozen.value = true;
    } catch {
      // Ignore snapshot failures and allow live webview sync to proceed.
    }
  }

  function startDragCapture() {
    const tab = options.currentTab.value;
    const rect = options.viewportRef.value?.getBoundingClientRect();
    const width = rect ? Math.round(rect.width) : 0;
    const height = rect ? Math.round(rect.height) : 0;
    if (!options.stageInteractive.value || !tab?.committed || width <= 0 || height <= 0) return;
    void captureFrozenSnapshot(tab.id, width, height, ++captureSeq);
  }

  watch(options.geometryTransitioning, (transitioning) => {
    cancelClearTimer();
    if (!transitioning) {
      releaseDragFreeze();
      return;
    }
    startDragCapture();
  });

  watch(
    [() => options.currentTab.value?.id, options.stageInteractive],
    ([, interactive]) => {
      if (!interactive || !options.geometryTransitioning.value) resetSnapshot();
    },
  );

  onScopeDispose(resetSnapshot);

  return { dragSnapshot, dragFrozen };
}
