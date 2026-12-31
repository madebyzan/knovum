import type { ComputedRef, Ref, WatchSource } from "vue";
import { toast } from "vue-sonner";

import { useWebviewHost, type WebviewSlotBounds } from "../../../../foundation/desktop/use-webview-host";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { EmbeddedPublishBounds } from "../../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import { normalizeBrowserZoom } from "../browser-preferences";
import { getSyncedNavSeq, isTabMounted, markTabMounted, setSyncedNavSeq } from "../browser-runtime-bridge";
import {
  openEmbeddedPublishBrowser,
  setEmbeddedPublishBrowserZoom,
  syncEmbeddedPublishBrowser,
} from "../publish-ipc";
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

const HIDDEN_BOUNDS: EmbeddedPublishBounds = { x: 0, y: 0, width: 1, height: 1 };

/**
 * Synchronizes a DOM viewport placeholder with its child desktop WKWebView/WebView2.
 * Keeps newly navigating tabs hidden behind the HTML loading stage until committed,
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
    await syncEmbeddedPublishBrowser({ tabId, bounds: HIDDEN_BOUNDS, visible: false }).catch(() => undefined);
  }

  async function ensureTabNavigated(tab: EmbeddedBrowserTab, bounds: WebviewSlotBounds): Promise<boolean> {
    const prevNavSeq = getSyncedNavSeq(tab.id);
    if (isTabMounted(tab.id) && prevNavSeq === tab.navSeq) return false;
    await openEmbeddedPublishBrowser({ tabId: tab.id, url: tab.url, bounds, userAgent: tab.userAgent });
    markTabMounted(tab.id);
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
    const effective = normalizeBrowserZoom((tab.zoom ?? 1) * (deviceScaleRatio.value ?? 1));
    const zoomKey = `${tab.id}:${tab.navSeq}:${effective}`;
    if (zoomKey === lastAppliedZoomKey) return;
    await setEmbeddedPublishBrowserZoom({ tabId: tab.id, zoom: effective }).catch(() => undefined);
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
        await syncEmbeddedPublishBrowser({ tabId: tab.id, bounds, visible: true });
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
