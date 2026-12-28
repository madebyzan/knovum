import { getCurrentScope, onScopeDispose, ref } from "vue";

import { writeDesktopClipboardText } from "../../../foundation/desktop/clipboard";
import { openExternalUrl } from "../../../foundation/desktop/opener";
import { i18n } from "../../../foundation/i18n/instance";
import type { EmbeddedPublishBounds } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import type { EmbeddedPublishBrowserUpdate } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUpdate";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { getPlatformSpec } from "./destinations/catalog";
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
  loading?: boolean | undefined;
  faviconUrl?: string | undefined;
  zoom?: number | undefined;
}

const tabs = ref<EmbeddedBrowserTab[]>([]);
const activeTabId = ref<string | null>(null);
let activatedTabId: string | null = null;
let unlistenUpdates: (() => void) | null = null;
let pendingListen: Promise<void> | null = null;
let listenerRefs = 0;

function faviconUrlFromUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? `${parsed.origin}/favicon.ico`
      : undefined;
  } catch {
    return undefined;
  }
}

function normalizeInputUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//iu.test(trimmed)) return trimmed;
  if (trimmed.includes(".") && !trimmed.includes(" ")) return `https://${trimmed}`;
  const encoded = encodeURIComponent(trimmed);
  return String(i18n.global.locale.value) === "zh-CN"
    ? `https://cn.bing.com/search?q=${encoded}`
    : `https://www.google.com/search?q=${encoded}`;
}

function labelFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./u, "");
  } catch {
    return url.slice(0, 24);
  }
}

function applyBrowserUpdate(update: EmbeddedPublishBrowserUpdate): void {
  const tab = tabs.value.find((item) => item.id === update.tabId);
  if (!tab) return;
  if (typeof update.url === "string" && update.url.trim()) {
    tab.url = update.url.trim();
    tab.faviconUrl = faviconUrlFromUrl(tab.url);
  }
  if (typeof update.title === "string" && update.title.trim()) tab.title = update.title.trim();
  if (typeof update.loading === "boolean") tab.loading = update.loading;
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
        // Ignore when running outside the Tauri desktop runtime.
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

export function usePublishBrowser() {
  if (getCurrentScope()) onScopeDispose(retainBrowserUpdates());

  const activeTab = (): EmbeddedBrowserTab | undefined =>
    tabs.value.find((tab) => tab.id === activeTabId.value);

  async function hideAllTabs(bounds: EmbeddedPublishBounds): Promise<void> {
    activatedTabId = null;
    await Promise.all(
      tabs.value.map((tab) =>
        syncEmbeddedPublishBrowser({ tabId: tab.id, bounds, visible: false }).catch(() => undefined),
      ),
    );
  }

  async function openTab(
    options: { platformId?: SocialPlatformId | undefined; url: string; title?: string | undefined },
    bounds: EmbeddedPublishBounds,
  ): Promise<EmbeddedBrowserTab> {
    const resolvedUrl = normalizeInputUrl(options.url);
    const existing = options.platformId
      ? tabs.value.find((t) => t.platformId === options.platformId)
      : undefined;
    const tab: EmbeddedBrowserTab = existing ?? {
      id: options.platformId ? `plat-${options.platformId}` : `web-${Date.now()}`,
      platformId: options.platformId,
      title: options.title || labelFromUrl(resolvedUrl),
      url: resolvedUrl,
      loading: true,
      faviconUrl: faviconUrlFromUrl(resolvedUrl),
      zoom: 1,
    };
    tab.url = resolvedUrl;
    tab.loading = true;
    tab.faviconUrl = faviconUrlFromUrl(resolvedUrl);
    tab.zoom ??= 1;
    if (!existing) tabs.value = [...tabs.value, tab];
    await hideAllTabs(bounds);
    activeTabId.value = tab.id;
    activatedTabId = tab.id;
    await openEmbeddedPublishBrowser({ tabId: tab.id, url: resolvedUrl, bounds });
    return tab;
  }

  function openPlatformTab(
    platformId: SocialPlatformId,
    title: string,
    bounds: EmbeddedPublishBounds,
    customUrl?: string,
  ): Promise<EmbeddedBrowserTab> {
    return openTab({ platformId, title, url: customUrl || getPlatformSpec(platformId).composeUrl }, bounds);
  }

  async function selectTab(tabId: string | null, bounds: EmbeddedPublishBounds): Promise<void> {
    if (tabId && tabId === activatedTabId) {
      activeTabId.value = tabId;
      return;
    }
    await hideAllTabs(bounds);
    activeTabId.value = tabId;
    const tab = tabId ? tabs.value.find((t) => t.id === tabId) : undefined;
    if (!tab) return;
    activatedTabId = tab.id;
    await openEmbeddedPublishBrowser({ tabId: tab.id, url: tab.url, bounds });
  }

  async function closeTab(tabId: string): Promise<void> {
    await closeEmbeddedPublishBrowser(tabId).catch(() => undefined);
    if (activatedTabId === tabId) activatedTabId = null;
    tabs.value = tabs.value.filter((t) => t.id !== tabId);
    if (activeTabId.value === tabId) activeTabId.value = tabs.value.at(-1)?.id ?? null;
  }

  async function syncActiveBounds(bounds: EmbeddedPublishBounds, visible: boolean): Promise<void> {
    const current = activeTab();
    if (!current || !visible) return hideAllTabs(bounds);
    if (activatedTabId !== current.id) return selectTab(current.id, bounds);
    await syncEmbeddedPublishBrowser({ tabId: current.id, bounds, visible: true }).catch(() => undefined);
  }

  async function navigateActive(action: EmbeddedBrowserNavAction): Promise<void> {
    const current = activeTab();
    if (!current) return;
    if (action === "reload") current.loading = true;
    await navigateEmbeddedPublishBrowser({ tabId: current.id, action });
  }

  async function navigateActiveToUrl(rawUrl: string, bounds: EmbeddedPublishBounds): Promise<void> {
    const resolvedUrl = normalizeInputUrl(rawUrl);
    if (!resolvedUrl) return;
    const current = activeTab();
    if (!current) {
      await openTab({ url: resolvedUrl }, bounds);
      return;
    }
    current.url = resolvedUrl;
    current.loading = true;
    current.faviconUrl = faviconUrlFromUrl(resolvedUrl);
    if (!current.platformId) current.title = labelFromUrl(resolvedUrl);
    activatedTabId = current.id;
    await openEmbeddedPublishBrowser({ tabId: current.id, url: resolvedUrl, bounds });
  }

  async function setActiveZoom(zoom: number): Promise<void> {
    const current = activeTab();
    if (!current) return;
    const clamped = Math.round(Math.min(2, Math.max(0.5, zoom)) * 100) / 100;
    current.zoom = clamped;
    await setEmbeddedPublishBrowserZoom({ tabId: current.id, zoom: clamped });
  }

  async function findInActive(query: string, forward: boolean): Promise<void> {
    const current = activeTab();
    if (current) await findInEmbeddedPublishBrowser({ tabId: current.id, query, forward });
  }

  async function copyActiveUrl(): Promise<boolean> {
    const current = activeTab();
    if (!current) return false;
    await writeDesktopClipboardText(current.url);
    return true;
  }

  async function openActiveInExternalBrowser(): Promise<void> {
    const current = activeTab();
    if (current) await openExternalUrl(current.url);
  }

  return {
    tabs,
    activeTabId,
    activeTab,
    openTab,
    openPlatformTab,
    selectTab,
    closeTab,
    syncActiveBounds,
    hideAllTabs,
    navigateActive,
    navigateActiveToUrl,
    setActiveZoom,
    findInActive,
    printActive: () => navigateActive("print"),
    clearActiveData: () => navigateActive("clear_data"),
    copyActiveUrl,
    openActiveInExternalBrowser,
  };
}
