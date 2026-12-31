import type { EmbeddedPublishBrowserDownload } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserDownload";
import type { EmbeddedPublishBrowserOpenTab } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserOpenTab";
import type { EmbeddedPublishBrowserUpdate } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUpdate";
import {
  listenEmbeddedPublishBrowserDownload,
  listenEmbeddedPublishBrowserOpenTab,
  listenEmbeddedPublishBrowserUpdates,
} from "./publish-ipc";

export interface BrowserRuntimeHandlers {
  readonly onUpdate: (update: EmbeddedPublishBrowserUpdate) => void;
  readonly onOpenTab: (payload: EmbeddedPublishBrowserOpenTab) => void;
  readonly onDownload?: (payload: EmbeddedPublishBrowserDownload) => void;
}

const mountedTabIds = new Set<string>();
const syncedNavSeqByTab = new Map<string, number>();
let activeHandlers: BrowserRuntimeHandlers | null = null;
let unlistenAll: (() => void) | null = null;
let pendingListen: Promise<void> | null = null;
let listenerRefs = 0;

export function retainBrowserRuntimeListeners(handlers: BrowserRuntimeHandlers): () => void {
  activeHandlers = handlers;
  listenerRefs += 1;
  if (!unlistenAll && !pendingListen) {
    pendingListen = (async () => {
      try {
        const stops = await Promise.all([
          listenEmbeddedPublishBrowserUpdates((payload) => activeHandlers?.onUpdate(payload)),
          listenEmbeddedPublishBrowserOpenTab((payload) => activeHandlers?.onOpenTab(payload)),
          listenEmbeddedPublishBrowserDownload((payload) => activeHandlers?.onDownload?.(payload)),
        ]);
        const stopAll = () => {
          for (const stop of stops) stop();
        };
        if (listenerRefs <= 0) {
          stopAll();
        } else {
          unlistenAll = stopAll;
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
      unlistenAll?.();
      unlistenAll = null;
      activeHandlers = null;
    }
  };
}

export const isTabMounted = (tabId: string): boolean => mountedTabIds.has(tabId);
export const markTabMounted = (tabId: string): void => void mountedTabIds.add(tabId);
export const getSyncedNavSeq = (tabId: string): number | undefined => syncedNavSeqByTab.get(tabId);
export const setSyncedNavSeq = (tabId: string, navSeq: number): void =>
  void syncedNavSeqByTab.set(tabId, navSeq);
export const clearMountedTabTracking = (tabId: string): void => {
  mountedTabIds.delete(tabId);
  syncedNavSeqByTab.delete(tabId);
};
