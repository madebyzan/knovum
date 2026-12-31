import { onScopeDispose, shallowRef, watch, type ComputedRef, type Ref } from "vue";

import { captureSpaceBrowserSnapshot } from "../browser-ipc";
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

  watch(options.geometryTransitioning, (transitioning) => {
    cancelClearTimer();
    if (!transitioning) {
      captureSeq += 1;
      dragFrozen.value = false;
      if (dragSnapshot.value) {
        clearTimer = setTimeout(() => {
          clearTimer = undefined;
          dragSnapshot.value = null;
        }, REVEAL_CLEANUP_DELAY_MS);
      }
      return;
    }
    const tab = options.currentTab.value;
    const rect = options.viewportRef.value?.getBoundingClientRect();
    const width = rect ? Math.round(rect.width) : 0;
    const height = rect ? Math.round(rect.height) : 0;
    if (!options.stageInteractive.value || !tab?.committed || width <= 0 || height <= 0) return;
    const tabId = tab.id;
    const seq = ++captureSeq;
    void captureSpaceBrowserSnapshot(tabId)
      .then(async (url) => {
        if (!url || seq !== captureSeq || !options.geometryTransitioning.value) return;
        if (options.currentTab.value?.id !== tabId) return;
        await decodeImage(url);
        if (seq !== captureSeq || !options.geometryTransitioning.value) return;
        dragSnapshot.value = { url, width, height };
        dragFrozen.value = true;
      })
      .catch(() => undefined);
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
