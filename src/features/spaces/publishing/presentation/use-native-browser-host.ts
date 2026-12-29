import { useEventListener, useRafFn, useResizeObserver } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { onBeforeUnmount, reactive, watch, type ComputedRef, type Ref, type WatchSource } from "vue";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { EmbeddedPublishBounds } from "../../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import type { EmbeddedBrowserTab, usePublishBrowser } from "../use-publish-browser";

interface NativeBrowserHostOptions {
  readonly browser: ReturnType<typeof usePublishBrowser>;
  readonly stageRef: Ref<HTMLDivElement | null>;
  readonly viewportRef: Ref<HTMLDivElement | null>;
  readonly currentTab: ComputedRef<EmbeddedBrowserTab | undefined>;
  readonly shouldShow: ComputedRef<boolean>;
  readonly geometryTransitioning: ComputedRef<boolean>;
  readonly deviceScaleRatio: ComputedRef<number | null>;
  readonly layoutTriggers: readonly WatchSource<unknown>[];
}

/**
 * Synchronizes a DOM viewport placeholder with its native child WKWebView/WebView2.
 * Keeps newly navigating tabs hidden behind the HTML loading stage until WebKit commits,
 * persists navigation sync state across remounts so tab switches never force-reload live pages,
 * and composes device-emulation scale into native webview zoom cleanly.
 */
export function useNativeBrowserHost(options: NativeBrowserHostOptions) {
  const { browser, stageRef, viewportRef, currentTab, shouldShow, geometryTransitioning, deviceScaleRatio } =
    options;
  const measuredViewport = reactive({ width: 0, height: 0 });

  let syncToken = 0;
  let ipcChain: Promise<void> = Promise.resolve();
  let nativeVisible = false;
  let lastLayoutSignature = "";
  let lastAppliedZoomKey = "";
  let lastTabId = "";

  function enqueueIpc(task: () => Promise<void>): Promise<void> {
    const next = ipcChain.then(task, task);
    ipcChain = next.catch(() => undefined);
    return next;
  }

  function readViewportBounds(): EmbeddedPublishBounds | undefined {
    const rect = viewportRef.value?.getBoundingClientRect();
    if (!rect || rect.width < 20 || rect.height < 20) return undefined;
    const bounds: EmbeddedPublishBounds = {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
    measuredViewport.width = bounds.width;
    measuredViewport.height = bounds.height;
    return bounds;
  }

  async function hideActiveNativeTabNow(fallbackTabId?: string): Promise<void> {
    if (!nativeVisible) return;
    const tabId = lastTabId || fallbackTabId || currentTab.value?.id;
    nativeVisible = false;
    lastLayoutSignature = "";
    if (!tabId) return;
    await browser.hideAllNativeTabs(tabId).catch(() => undefined);
  }

  function hideNativeWebview(): Promise<void> {
    const token = ++syncToken;
    return enqueueIpc(async () => {
      if (token !== syncToken) return;
      await hideActiveNativeTabNow();
    });
  }

  async function ensureTabNavigated(
    tab: EmbeddedBrowserTab,
    bounds: EmbeddedPublishBounds,
  ): Promise<boolean> {
    const prevNavSeq = browser.getSyncedNavSeq(tab.id);
    if (browser.isTabMounted(tab.id) && prevNavSeq === tab.navSeq) return false;
    await browser.mountOrNavigateNativeTab(tab.id, tab.url, bounds);
    browser.setSyncedNavSeq(tab.id, tab.navSeq);
    lastTabId = tab.id;
    if (!tab.committed) {
      nativeVisible = false;
      lastLayoutSignature = "";
    }
    return true;
  }

  async function syncEffectiveZoom(tab: EmbeddedBrowserTab): Promise<void> {
    const scale = deviceScaleRatio.value ?? 1;
    const effective = Math.round(clamp((tab.zoom ?? 1) * scale, 0.5, 2) * 100) / 100;
    const zoomKey = `${tab.id}:${effective}`;
    if (zoomKey === lastAppliedZoomKey) return;
    await browser.applyNativeZoom(tab.id, effective).catch(() => undefined);
    lastAppliedZoomKey = zoomKey;
  }

  async function applyVisibleTab(
    tab: EmbeddedBrowserTab,
    bounds: EmbeddedPublishBounds,
    token: number,
  ): Promise<void> {
    const navigated = await ensureTabNavigated(tab, bounds);
    if (token !== syncToken) return;
    if (!tab.committed) {
      await hideActiveNativeTabNow(tab.id);
      return;
    }
    const signature = `${tab.id}:${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;
    if (navigated || !nativeVisible || signature !== lastLayoutSignature) {
      await browser.showNativeTab(tab.id, bounds);
      lastTabId = tab.id;
      lastLayoutSignature = signature;
      nativeVisible = true;
    }
    await syncEffectiveZoom(tab);
  }

  function syncNativeWebview(): Promise<void> {
    const token = ++syncToken;
    const tab = currentTab.value;
    const bounds = shouldShow.value && tab ? readViewportBounds() : undefined;
    if (!bounds || !tab) return hideNativeWebview();
    return enqueueIpc(async () => {
      if (token !== syncToken) return;
      try {
        await applyVisibleTab(tab, bounds, token);
      } catch (caught) {
        await hideActiveNativeTabNow(tab.id);
        if (token === syncToken) toast.error(getErrorMessage(caught));
      }
    });
  }

  const singleFrameSync = useRafFn(() => void syncNativeWebview(), { immediate: false, once: true });
  const continuousGeometrySync = useRafFn(
    () => {
      if (shouldShow.value) void syncNativeWebview();
    },
    { immediate: false },
  );

  function scheduleBoundsSync() {
    if (shouldShow.value) singleFrameSync.resume();
  }

  useResizeObserver(stageRef, scheduleBoundsSync);
  useResizeObserver(viewportRef, scheduleBoundsSync);
  useEventListener(globalThis, "resize", scheduleBoundsSync);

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

  watch(
    [
      viewportRef,
      () =>
        currentTab.value
          ? `${currentTab.value.id}:${currentTab.value.navSeq}:${currentTab.value.committed}:${currentTab.value.zoom ?? 1}`
          : "",
      deviceScaleRatio,
      shouldShow,
    ],
    ([slot, , , visible]) => {
      if (!visible) {
        void hideNativeWebview();
        return;
      }
      if (slot) void syncNativeWebview();
    },
    { immediate: true, flush: "post" },
  );

  watch(options.layoutTriggers, () => scheduleBoundsSync(), { flush: "post" });

  onBeforeUnmount(() => {
    continuousGeometrySync.pause();
    singleFrameSync.pause();
    void hideNativeWebview();
  });

  return { measuredViewport };
}
