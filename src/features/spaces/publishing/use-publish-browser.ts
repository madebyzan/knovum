import { clamp } from "es-toolkit";
import { getCurrentScope, onScopeDispose, ref } from "vue";

import { writeDesktopClipboardText } from "../../../foundation/desktop/clipboard";
import { openExternalUrl } from "../../../foundation/desktop/opener";
import type { EmbeddedPublishBrowserAction } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserAction";
import type { EmbeddedPublishBrowserOpenTab } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserOpenTab";
import type { EmbeddedPublishBrowserUpdate } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUpdate";
import type { EmbeddedPublishBrowserUserAgent } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUserAgent";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { clearBrowserHistory, recordBrowserNavigation, stepBrowserHistory } from "./browser-history";
import { readOriginZoom, writeOriginZoom } from "./browser-preferences";
import { clearMountedTabTracking, retainBrowserRuntimeListeners } from "./browser-runtime-bridge";
import { browserTabLabelFromUrl, faviconUrlFromUrl, normalizeBrowserInput } from "./browser-url";
import { getPlatformSpec, resolvePlatformIdFromUrl } from "./destinations/catalog";
import {
  closeEmbeddedPublishBrowser,
  findInEmbeddedPublishBrowser,
  navigateEmbeddedPublishBrowser,
} from "./publish-ipc";

export type EmbeddedBrowserNavAction = EmbeddedPublishBrowserAction;

export interface EmbeddedBrowserTab {
  id: string;
  platformId?: SocialPlatformId | undefined;
  title: string;
  url: string;
  navSeq: number;
  committed: boolean;
  loading?: boolean | undefined;
  faviconUrl?: string | undefined;
  zoom?: number | undefined;
  userAgent: EmbeddedPublishBrowserUserAgent;
  canGoBack: boolean;
  canGoForward: boolean;
}

const MIN_BROWSER_ZOOM = 0.25;
const MAX_BROWSER_ZOOM = 2;

const tabs = ref<EmbeddedBrowserTab[]>([]);
const activeTabId = ref<string | null>(null);
let nextTabSeq = 0;

function createTabRecord(options: {
  url: string;
  platformId?: SocialPlatformId | undefined;
  title?: string | undefined;
  userAgent?: EmbeddedPublishBrowserUserAgent | undefined;
}): EmbeddedBrowserTab {
  const id = `web-${Date.now()}-${++nextTabSeq}`;
  const history = recordBrowserNavigation(id, options.url);
  return {
    id,
    platformId: options.platformId,
    title: options.title || browserTabLabelFromUrl(options.url),
    url: options.url,
    navSeq: 1,
    committed: false,
    loading: true,
    faviconUrl: faviconUrlFromUrl(options.url),
    zoom: readOriginZoom(options.url) ?? 1,
    userAgent: options.userAgent ?? "desktop",
    canGoBack: history.canGoBack,
    canGoForward: history.canGoForward,
  };
}

function beginTabNavigation(
  tab: EmbeddedBrowserTab,
  resolvedUrl: string,
  platformId: SocialPlatformId | undefined,
  title?: string,
): void {
  const history = recordBrowserNavigation(tab.id, resolvedUrl);
  Object.assign(tab, {
    url: resolvedUrl,
    platformId,
    navSeq: tab.navSeq + 1,
    committed: false,
    loading: true,
    faviconUrl: faviconUrlFromUrl(resolvedUrl),
    zoom: readOriginZoom(resolvedUrl) ?? tab.zoom ?? 1,
    canGoBack: history.canGoBack,
    canGoForward: history.canGoForward,
    ...(title ? { title } : {}),
  });
}

function applyTabUrlUpdate(tab: EmbeddedBrowserTab, rawUrl: string): void {
  const url = rawUrl.trim();
  if (!url) return;
  const history = recordBrowserNavigation(tab.id, url);
  Object.assign(tab, {
    url,
    platformId: resolvePlatformIdFromUrl(url),
    faviconUrl: faviconUrlFromUrl(url),
    zoom: readOriginZoom(url) ?? tab.zoom ?? 1,
    canGoBack: history.canGoBack,
    canGoForward: history.canGoForward,
  });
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
  if (!update.loading) tab.committed = true;
}

function applyOpenTabEvent(payload: EmbeddedPublishBrowserOpenTab): void {
  const resolvedUrl = normalizeBrowserInput(payload.url);
  if (!resolvedUrl) return;
  const sourceTab = tabs.value.find((item) => item.id === payload.sourceTabId);
  const tab = createTabRecord({
    url: resolvedUrl,
    platformId: resolvePlatformIdFromUrl(resolvedUrl),
    userAgent: sourceTab?.userAgent ?? "desktop",
  });
  tabs.value = [...tabs.value, tab];
  activeTabId.value = tab.id;
}

export function usePublishBrowser() {
  if (getCurrentScope()) {
    onScopeDispose(retainBrowserRuntimeListeners({ onUpdate: applyBrowserUpdate, onOpenTab: applyOpenTabEvent }));
  }

  const findTab = (tabId: string) => tabs.value.find((tab) => tab.id === tabId);
  const activeTab = () => (activeTabId.value ? findTab(activeTabId.value) : undefined);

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
    if (!existing) {
      const created = createTabRecord({ url: resolvedUrl, platformId: resolvedPlatformId, title: options.title });
      tabs.value = [...tabs.value, created];
      activeTabId.value = created.id;
      return created;
    }
    beginTabNavigation(existing, resolvedUrl, resolvedPlatformId);
    activeTabId.value = existing.id;
    return existing;
  }

  const openPlatformTab = (platformId: SocialPlatformId, title: string, customUrl?: string) =>
    openTab({ platformId, title, url: customUrl || getPlatformSpec(platformId).composeUrl, preserveExisting: !customUrl });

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
    beginTabNavigation(current, resolvedUrl, resolvePlatformIdFromUrl(resolvedUrl), browserTabLabelFromUrl(resolvedUrl));
    return resolvedUrl;
  }

  async function closeTab(tabId: string): Promise<void> {
    tabs.value = tabs.value.filter((tab) => tab.id !== tabId);
    if (activeTabId.value === tabId) activeTabId.value = null;
    await closeEmbeddedPublishBrowser(tabId).catch(() => undefined);
    clearMountedTabTracking(tabId);
    clearBrowserHistory(tabId);
  }

  async function reloadTab(tabId: string): Promise<void> {
    const target = findTab(tabId);
    if (!target) return;
    if (!target.committed) return void Object.assign(target, { navSeq: target.navSeq + 1, loading: true });
    target.loading = true;
    await navigateEmbeddedPublishBrowser({ tabId: target.id, action: "reload" });
  }

  async function navigateActive(action: EmbeddedBrowserNavAction): Promise<void> {
    const current = activeTab();
    if (!current) return;
    if (action === "reload") return reloadTab(current.id);
    if (action === "stop") {
      current.loading = false;
      current.committed = true;
    } else if (action === "back" || action === "forward") {
      Object.assign(current, stepBrowserHistory(current.id, action));
    }
    await navigateEmbeddedPublishBrowser({ tabId: current.id, action });
  }

  function setActiveZoom(zoom: number): void {
    const current = activeTab();
    if (!current) return;
    const clamped = Math.round(clamp(zoom, MIN_BROWSER_ZOOM, MAX_BROWSER_ZOOM) * 100) / 100;
    current.zoom = clamped;
    writeOriginZoom(current.url, clamped);
  }

  function setActiveUserAgent(userAgent: EmbeddedPublishBrowserUserAgent): void {
    const current = activeTab();
    if (!current || current.userAgent === userAgent) return;
    Object.assign(current, { userAgent, navSeq: current.navSeq + 1, committed: false, loading: true });
  }

  const findInActive = async (query: string, forward: boolean) => {
    const tab = activeTab();
    if (tab) await findInEmbeddedPublishBrowser({ tabId: tab.id, query, forward });
  };
  const copyTabUrl = async (tabId: string) => {
    const tab = findTab(tabId);
    if (!tab) return false;
    await writeDesktopClipboardText(tab.url);
    return true;
  };
  const openTabInExternalBrowser = async (tabId: string) => {
    const tab = findTab(tabId);
    if (tab) await openExternalUrl(tab.url);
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
    navigateActive,
    setActiveZoom,
    setActiveUserAgent,
    findInActive,
    printActive: () => navigateActive("print"),
    clearActiveData: () => navigateActive("clear_data"),
    copyTabUrl,
    openTabInExternalBrowser,
    copyActiveUrl: () => (activeTabId.value ? copyTabUrl(activeTabId.value) : Promise.resolve(false)),
    openActiveInExternalBrowser: () =>
      activeTabId.value ? openTabInExternalBrowser(activeTabId.value) : Promise.resolve(),
  };
}
