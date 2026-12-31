import { clamp } from "es-toolkit";
import type { ComputedRef, Ref, WatchSource } from "vue";
import { toast } from "vue-sonner";

import { useWebviewHost, type WebviewSlotBounds } from "../../../../foundation/desktop/use-webview-host";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import {
  applyWebviewZoom,
  getSyncedNavSeq,
  hideAllWebviewTabs,
  isTabMounted,
  mountOrNavigateWebviewTab,
  setSyncedNavSeq,
  showWebviewTab,
} from "../browser-runtime-bridge";
import type { EmbeddedBrowserTab } from "../use-publish-browser";

interface WebviewBrowserHostOptions {
  readonly stageRef: Ref<HTMLDivElement | null>;
  readonly viewportRef: Ref<HTMLDivElement | null>;
  readonly currentTab: ComputedRef<EmbeddedBrowserTab | undefined>;
  readonly shouldShow: ComputedRef<boolean>;
  readonly geometryTransitioning: ComputedRef<boolean>;
  readonly deviceScaleRatio: ComputedRef<number | null>;
  readonly layoutTriggers: readonly WatchSource<unknown>[];
}

const MIN_EFFECTIVE_ZOOM = 0.25;
const MAX_EFFECTIVE_ZOOM = 2;

/**
 * Synchronizes a DOM viewport placeholder with its child desktop WKWebView/WebView2.
 * Keeps newly navigating tabs hidden behind the HTML loading stage until WebKit commits,
 * persists navigation sync state across remounts so tab switches never force-reload live pages,
 * and composes device-emulation scale into webview zoom cleanly.
 */
export function useWebviewBrowserHost(options: WebviewBrowserHostOptions) {
  const { stageRef, viewportRef, currentTab, shouldShow, geometryTransitioning, deviceScaleRatio } =
    options;

  let webviewVisible = false;
  let lastLayoutSignature = "";
  let lastAppliedZoomKey = "";
  let lastTabId = "";

  async function hideActiveWebviewTabNow(fallbackTabId?: string): Promise<void> {
    if (!webviewVisible) return;
    const tabId = lastTabId || fallbackTabId || currentTab.value?.id;
    webviewVisible = false;
    lastLayoutSignature = "";
    if (!tabId) return;
    await hideAllWebviewTabs(tabId).catch(() => undefined);
  }

  async function ensureTabNavigated(tab: EmbeddedBrowserTab, bounds: WebviewSlotBounds): Promise<boolean> {
    const prevNavSeq = getSyncedNavSeq(tab.id);
    if (isTabMounted(tab.id) && prevNavSeq === tab.navSeq) return false;
    await mountOrNavigateWebviewTab(tab.id, tab.url, bounds, tab.userAgent);
    setSyncedNavSeq(tab.id, tab.navSeq);
    lastTabId = tab.id;
    lastAppliedZoomKey = "";
    if (!tab.committed) {
      webviewVisible = false;
      lastLayoutSignature = "";
    }
    return true;
  }

  async function syncEffectiveZoom(tab: EmbeddedBrowserTab): Promise<void> {
    const scale = deviceScaleRatio.value ?? 1;
    const effective =
      Math.round(clamp((tab.zoom ?? 1) * scale, MIN_EFFECTIVE_ZOOM, MAX_EFFECTIVE_ZOOM) * 100) / 100;
    const zoomKey = `${tab.id}:${tab.navSeq}:${effective}`;
    if (zoomKey === lastAppliedZoomKey) return;
    await applyWebviewZoom(tab.id, effective).catch(() => undefined);
    lastAppliedZoomKey = zoomKey;
  }

  const { measuredViewport } = useWebviewHost({
    viewportRef,
    observeTargets: [stageRef],
    shouldShow,
    geometryTransitioning,
    stateTriggers: [
      () =>
        currentTab.value
          ? `${currentTab.value.id}:${currentTab.value.navSeq}:${currentTab.value.committed}:${currentTab.value.loading ?? false}:${currentTab.value.zoom ?? 1}:${currentTab.value.userAgent}`
          : "",
      deviceScaleRatio,
    ],
    layoutTriggers: options.layoutTriggers,
    onHide: () => hideActiveWebviewTabNow(),
    onSync: async (bounds, isStale) => {
      const tab = currentTab.value;
      if (!tab) {
        await hideActiveWebviewTabNow();
        return;
      }
      const navigated = await ensureTabNavigated(tab, bounds);
      if (isStale()) return;
      if (!tab.committed) {
        await hideActiveWebviewTabNow(tab.id);
        return;
      }
      const signature = `${tab.id}:${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;
      if (navigated || !webviewVisible || signature !== lastLayoutSignature) {
        await showWebviewTab(tab.id, bounds);
        lastTabId = tab.id;
        lastLayoutSignature = signature;
        webviewVisible = true;
      }
      await syncEffectiveZoom(tab);
    },
    onError: async (caught, isStale) => {
      await hideActiveWebviewTabNow(currentTab.value?.id);
      if (!isStale()) toast.error(getErrorMessage(caught));
    },
  });

  return { measuredViewport };
}
