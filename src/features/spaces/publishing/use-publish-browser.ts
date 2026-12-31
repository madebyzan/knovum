import { clamp } from "es-toolkit";
import { getCurrentScope, onScopeDispose, ref } from "vue";

import { writeDesktopClipboardText } from "../../../foundation/desktop/clipboard";
import { openExternalUrl } from "../../../foundation/desktop/opener";
import type { EmbeddedPublishBounds } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import type { EmbeddedPublishBrowserUpdate } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUpdate";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { browserTabLabelFromUrl, faviconUrlFromUrl, normalizeBrowserInput } from "./browser-url";
import { getPlatformSpec, resolvePlatformIdFromUrl } from "./destinations/catalog";
import {
  closeEmbeddedPublishBrowser,
  findInEmbeddedPublishBrowser,
  listenEmbeddedPublishBrowserUpdates,
  navigateEmbeddedPublishBrowser,
  openEmbeddedPublishBrowser,
  setEmbeddedPublishBrowserZoom,
  syncEmbeddedPublishBrowser,
} from "./publish-ipc";

export type EmbeddedBrowserNavAction = "back" | "forward" | "reload" | "print" | "clear_data";

export interface EmbeddedBrowserTab {
  id: string;
  platformId?: SocialPlatformId | undefined;
  title: string;
  url: string;
  /** Incremented only on explicit user navigation so in-page redirects don't re-invoke open(). */
  navSeq: number;
  /** True once the document commits in the native webview (keeps loading stage visible before commit). */
  committed: boolean;
  loading?: boolean | undefined;
  faviconUrl?: string | undefined;
  zoom?: number | undefined;
}

const HIDDEN_BOUNDS: EmbeddedPublishBounds = { x: 0, y: 0, width: 1, height: 1 };
const MIN_BROWSER_ZOOM = 0.25;
const MAX_BROWSER_ZOOM = 2;

const tabs = ref<EmbeddedBrowserTab[]>([]);
const activeTabId = ref<string | null>(null);
const mountedTabIds = new Set<string>();
const syncedNavSeqByTab = new Map<string, number>();
let nextTabSeq = 0;
let unlistenUpdates: (() => void) | null = null;
let pendingListen: Promise<void> | null = null;
let listenerRefs = 0;

function applyTabUrlUpdate(tab: EmbeddedBrowserTab, rawUrl: string): void {
  const url = rawUrl.trim();
  if (!url) return;
  tab.url = url;
  tab.platformId = resolvePlatformIdFromUrl(url);
  tab.faviconUrl = faviconUrlFromUrl(url);
}

function applyBrowserUpdate(update: EmbeddedPublishBrowserUpdate): void {
  const tab = tabs.value.find((item) => item.id === update.tabId);
  if (!tab) return;
  if (typeof update.url === "string") applyTabUrlUpdate(tab, update.url);
  if (typeof update.title === "string" && update.title.trim()) {
    tab.title = update.title.trim();
    tab.committed = true;
  }
  if (typeof update.loading !== "boolean") return;
  tab.loading = update.loading;
  if (!update.loading) {
    tab.committed = true;
  }
}

function retainBrowserUpdates(): () => void {
  listenerRefs += 1;
  if (!unlistenUpdates && !pendingListen) {
    pendingListen = (async () => {
      try {
        const unlisten = await listenEmbeddedPublishBrowserUpdates(applyBrowserUpdate);
        if (listenerRefs <= 0) unlisten();
        else unlistenUpdates = unlisten;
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
    if (listenerRefs === 0 && unlistenUpdates) {
      unlistenUpdates();
      unlistenUpdates = null;
    }
  };
}

const isTabMounted = (tabId: string) => mountedTabIds.has(tabId);
const getSyncedNavSeq = (tabId: string) => syncedNavSeqByTab.get(tabId);
const setSyncedNavSeq = (tabId: string, navSeq: number) => void syncedNavSeqByTab.set(tabId, navSeq);
const showWebviewTab = (tabId: string, bounds: EmbeddedPublishBounds) =>
  syncEmbeddedPublishBrowser({ tabId, bounds, visible: true });
const hideAllWebviewTabs = (tabId: string) =>
  syncEmbeddedPublishBrowser({ tabId, bounds: HIDDEN_BOUNDS, visible: false });
const applyWebviewZoom = (tabId: string, zoom: number) => setEmbeddedPublishBrowserZoom({ tabId, zoom });
const clearFindInTab = (tabId: string) => findInEmbeddedPublishBrowser({ tabId, query: "", forward: true });

async function mountOrNavigateWebviewTab(tabId: string, url: string, bounds: EmbeddedPublishBounds) {
  await openEmbeddedPublishBrowser({ tabId, url, bounds });
  mountedTabIds.add(tabId);
}

export function usePublishBrowser() {
  if (getCurrentScope()) onScopeDispose(retainBrowserUpdates());

  const findTab = (tabId: string): EmbeddedBrowserTab | undefined =>
    tabs.value.find((tab) => tab.id === tabId);
  const activeTab = (): EmbeddedBrowserTab | undefined =>
    activeTabId.value ? findTab(activeTabId.value) : undefined;

  function openTab(options: {
    platformId?: SocialPlatformId | undefined;
    url: string;
    title?: string | undefined;
    preserveExisting?: boolean | undefined;
  }): EmbeddedBrowserTab | undefined {
    const resolvedUrl = normalizeBrowserInput(options.url);
    if (!resolvedUrl) return undefined;
    const resolvedPlatformId = resolvePlatformIdFromUrl(resolvedUrl) ?? options.platformId;
    const existing = options.platformId
      ? tabs.value.find((tab) => tab.platformId === options.platformId)
      : undefined;
    if (existing && options.preserveExisting) {
      activeTabId.value = existing.id;
      return existing;
    }
    const tab: EmbeddedBrowserTab = existing ?? {
      id: `web-${Date.now()}-${++nextTabSeq}`,
      platformId: resolvedPlatformId,
      title: options.title || browserTabLabelFromUrl(resolvedUrl),
      url: resolvedUrl,
      navSeq: 0,
      committed: false,
      loading: true,
      faviconUrl: faviconUrlFromUrl(resolvedUrl),
      zoom: 1,
    };
    tab.url = resolvedUrl;
    tab.platformId = resolvedPlatformId;
    tab.navSeq += 1;
    Object.assign(tab, {
      committed: false,
      loading: true,
      faviconUrl: faviconUrlFromUrl(resolvedUrl),
      zoom: tab.zoom ?? 1,
    });
    if (!existing) tabs.value = [...tabs.value, tab];
    activeTabId.value = tab.id;
    return tab;
  }

  const openPlatformTab = (platformId: SocialPlatformId, title: string, customUrl?: string) =>
    openTab({
      platformId,
      title,
      url: customUrl || getPlatformSpec(platformId).composeUrl,
      preserveExisting: !customUrl,
    });

  function openUrlTab(rawUrl: string, title?: string): EmbeddedBrowserTab | undefined {
    const resolvedUrl = normalizeBrowserInput(rawUrl);
    if (!resolvedUrl) return undefined;
    const existing = tabs.value.find((tab) => tab.url === resolvedUrl);
    if (!existing) return openTab({ url: resolvedUrl, title });
    if (!existing.committed && title?.trim()) existing.title = title.trim();
    activeTabId.value = existing.id;
    return existing;
  }

  function navigateActiveToUrl(rawUrl: string): string | undefined {
    const resolvedUrl = normalizeBrowserInput(rawUrl);
    if (!resolvedUrl) return undefined;
    const current = activeTab();
    if (!current) return openTab({ url: resolvedUrl })?.url;
    Object.assign(current, {
      url: resolvedUrl,
      platformId: resolvePlatformIdFromUrl(resolvedUrl),
      navSeq: current.navSeq + 1,
      committed: false,
      loading: true,
      faviconUrl: faviconUrlFromUrl(resolvedUrl),
      title: browserTabLabelFromUrl(resolvedUrl),
    });
    return resolvedUrl;
  }

  async function closeTab(tabId: string): Promise<void> {
    tabs.value = tabs.value.filter((tab) => tab.id !== tabId);
    if (activeTabId.value === tabId) activeTabId.value = null;
    await closeEmbeddedPublishBrowser(tabId).catch(() => undefined);
    mountedTabIds.delete(tabId);
    syncedNavSeqByTab.delete(tabId);
  }

  async function reloadTab(tabId: string): Promise<void> {
    const target = findTab(tabId);
    if (!target) return;
    if (!target.committed) {
      target.navSeq += 1;
      target.loading = true;
      return;
    }
    target.loading = true;
    await navigateEmbeddedPublishBrowser({ tabId: target.id, action: "reload" });
  }

  async function navigateActive(action: EmbeddedBrowserNavAction): Promise<void> {
    const current = activeTab();
    if (!current) return;
    if (action === "reload") {
      await reloadTab(current.id);
      return;
    }
    await navigateEmbeddedPublishBrowser({ tabId: current.id, action });
  }

  function setActiveZoom(zoom: number): void {
    const current = activeTab();
    if (!current) return;
    current.zoom = Math.round(clamp(zoom, MIN_BROWSER_ZOOM, MAX_BROWSER_ZOOM) * 100) / 100;
  }

  const findInActive = async (query: string, forward: boolean) => {
    const current = activeTab();
    if (current) await findInEmbeddedPublishBrowser({ tabId: current.id, query, forward });
  };
  const copyTabUrl = async (tabId: string) => {
    const target = findTab(tabId);
    if (!target) return false;
    await writeDesktopClipboardText(target.url);
    return true;
  };
  const openTabInExternalBrowser = async (tabId: string) => {
    const target = findTab(tabId);
    if (target) await openExternalUrl(target.url);
  };
  const copyActiveUrl = async () => (activeTabId.value ? copyTabUrl(activeTabId.value) : false);
  const openActiveInExternalBrowser = async () => {
    if (activeTabId.value) await openTabInExternalBrowser(activeTabId.value);
  };

  return {
    tabs,
    activeTabId,
    activeTab,
    openPlatformTab,
    openUrlTab,
    navigateActiveToUrl,
    closeTab,
    reloadTab,
    isTabMounted,
    getSyncedNavSeq,
    setSyncedNavSeq,
    mountOrNavigateWebviewTab,
    showWebviewTab,
    hideAllWebviewTabs,
    applyWebviewZoom,
    clearFindInTab,
    navigateActive,
    setActiveZoom,
    findInActive,
    printActive: () => navigateActive("print"),
    clearActiveData: () => navigateActive("clear_data"),
    copyTabUrl,
    openTabInExternalBrowser,
    copyActiveUrl,
    openActiveInExternalBrowser,
  };
}
