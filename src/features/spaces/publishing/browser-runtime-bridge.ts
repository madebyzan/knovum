import type { EmbeddedPublishBounds } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import type { EmbeddedPublishBrowserOpenTab } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserOpenTab";
import type { EmbeddedPublishBrowserUpdate } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUpdate";
import type { EmbeddedPublishBrowserUserAgent } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUserAgent";
import {
  findInEmbeddedPublishBrowser,
  listenEmbeddedPublishBrowserOpenTab,
  listenEmbeddedPublishBrowserUpdates,
  openEmbeddedPublishBrowser,
  setEmbeddedPublishBrowserZoom,
  syncEmbeddedPublishBrowser,
} from "./publish-ipc";

const HIDDEN_BOUNDS: EmbeddedPublishBounds = { x: 0, y: 0, width: 1, height: 1 };

const mountedTabIds = new Set<string>();
const syncedNavSeqByTab = new Map<string, number>();
let unlistenUpdates: (() => void) | null = null;
let unlistenOpenTab: (() => void) | null = null;
let pendingListen: Promise<void> | null = null;
let listenerRefs = 0;

export function retainBrowserRuntimeListeners(handlers: {
  readonly onUpdate: (update: EmbeddedPublishBrowserUpdate) => void;
  readonly onOpenTab: (payload: EmbeddedPublishBrowserOpenTab) => void;
}): () => void {
  listenerRefs += 1;
  if (!unlistenUpdates && !pendingListen) {
    pendingListen = (async () => {
      try {
        const [stopUpdates, stopOpenTab] = await Promise.all([
          listenEmbeddedPublishBrowserUpdates(handlers.onUpdate),
          listenEmbeddedPublishBrowserOpenTab(handlers.onOpenTab),
        ]);
        if (listenerRefs <= 0) {
          stopUpdates();
          stopOpenTab();
        } else {
          unlistenUpdates = stopUpdates;
          unlistenOpenTab = stopOpenTab;
        }
      } catch {
        // Ignore outside the Tauri desktop runtime.
      } finally {
        pendingListen = null;
      }
    })();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    listenerRefs = Math.max(0, listenerRefs - 1);
    if (listenerRefs === 0) {
      unlistenUpdates?.();
      unlistenOpenTab?.();
      unlistenUpdates = null;
      unlistenOpenTab = null;
    }
  };
}

export const isTabMounted = (tabId: string): boolean => mountedTabIds.has(tabId);
export const getSyncedNavSeq = (tabId: string): number | undefined => syncedNavSeqByTab.get(tabId);
export const setSyncedNavSeq = (tabId: string, navSeq: number): void =>
  void syncedNavSeqByTab.set(tabId, navSeq);
export const clearMountedTabTracking = (tabId: string): void => {
  mountedTabIds.delete(tabId);
  syncedNavSeqByTab.delete(tabId);
};

export async function mountOrNavigateWebviewTab(
  tabId: string,
  url: string,
  bounds: EmbeddedPublishBounds,
  userAgent: EmbeddedPublishBrowserUserAgent = "desktop",
): Promise<void> {
  await openEmbeddedPublishBrowser({ tabId, url, bounds, userAgent });
  mountedTabIds.add(tabId);
}

export const showWebviewTab = (tabId: string, bounds: EmbeddedPublishBounds): Promise<void> =>
  syncEmbeddedPublishBrowser({ tabId, bounds, visible: true });

export const hideAllWebviewTabs = (tabId: string): Promise<void> =>
  syncEmbeddedPublishBrowser({ tabId, bounds: HIDDEN_BOUNDS, visible: false });

export const applyWebviewZoom = (tabId: string, zoom: number): Promise<void> =>
  setEmbeddedPublishBrowserZoom({ tabId, zoom });

export const clearFindInTab = (tabId: string): Promise<void> =>
  findInEmbeddedPublishBrowser({ tabId, query: "", forward: true });
