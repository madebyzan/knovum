import { onScopeDispose } from "vue";

import { writeDesktopClipboardText } from "../../../foundation/desktop/clipboard";
import { openExternalUrl } from "../../../foundation/desktop/opener";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { SpaceBrowserAction } from "../../../shared/contracts/generated/spaces/SpaceBrowserAction";
import type { SpaceBrowserDownload } from "../../../shared/contracts/generated/spaces/SpaceBrowserDownload";
import type { SpaceBrowserUserAgent } from "../../../shared/contracts/generated/spaces/SpaceBrowserUserAgent";
import { getPlatformSpec, resolvePlatformIdFromUrl } from "../publishing/destinations/catalog";
import { closeSpaceBrowser, findInSpaceBrowser, navigateSpaceBrowser } from "./browser-ipc";
import { normalizeBrowserZoom, readPersistedSpaceBrowserTabs, writeOriginZoom } from "./browser-preferences";
import { clearMountedTabTracking, retainBrowserRuntimeListeners } from "./browser-runtime-bridge";
import {
  activeBrowserTabId,
  applyBrowserOpenTabEvent,
  applyBrowserUpdateEvent,
  beginBrowserTabNavigation,
  browserTabs,
  clearBrowserCommitTimer,
  createBrowserTabRecord,
  persistBrowserSpaceTabs,
  scheduleBrowserCommitReveal,
  type EmbeddedBrowserTab,
} from "./browser-tab-state";
import { browserTabLabelFromUrl, normalizeBrowserInput } from "./browser-url";

export type { EmbeddedBrowserTab } from "./browser-tab-state";

const hydratedSpaces = new Set<string>();
let currentSpaceId = "";

export function mountBrowserRuntimeListeners(onDownload?: (payload: SpaceBrowserDownload) => void): void {
  const release = retainBrowserRuntimeListeners({
    onUpdate: applyBrowserUpdateEvent,
    onOpenTab: (payload) => applyBrowserOpenTabEvent(payload, currentSpaceId),
    ...(onDownload ? { onDownload } : {}),
  });
  onScopeDispose(release);
}

export function useSpaceBrowser() {
  const findTab = (tabId: string) => browserTabs.value.find((tab) => tab.id === tabId);
  const activeTab = () => (activeBrowserTabId.value ? findTab(activeBrowserTabId.value) : undefined);

  function activateSpace(spaceId: string | undefined): void {
    if (!spaceId) return;
    currentSpaceId = spaceId;
    if (hydratedSpaces.has(spaceId)) return;
    hydratedSpaces.add(spaceId);
    const existingIds = new Set(browserTabs.value.map((tab) => tab.id));
    const restored = readPersistedSpaceBrowserTabs(spaceId)
      .filter((item) => !existingIds.has(item.id))
      .map((item) => createBrowserTabRecord({ ...item, spaceId, loading: false }));
    if (restored.length > 0) browserTabs.value = [...browserTabs.value, ...restored];
  }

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
      ? browserTabs.value.find(
          (tab) => tab.spaceId === currentSpaceId && tab.platformId === options.platformId,
        )
      : undefined;
    if (existing && options.preserveExisting) {
      activeBrowserTabId.value = existing.id;
      return existing;
    }
    if (!existing) {
      const created = createBrowserTabRecord({
        spaceId: currentSpaceId,
        url: resolvedUrl,
        platformId: resolvedPlatformId,
        title: options.title,
      });
      browserTabs.value = [...browserTabs.value, created];
      activeBrowserTabId.value = created.id;
      scheduleBrowserCommitReveal(created);
      persistBrowserSpaceTabs(created.spaceId);
      return created;
    }
    beginBrowserTabNavigation(existing, resolvedUrl, resolvedPlatformId);
    activeBrowserTabId.value = existing.id;
    return existing;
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
    const existing = browserTabs.value.find(
      (tab) => tab.spaceId === currentSpaceId && tab.url === resolvedUrl,
    );
    if (!existing) return openTab({ url: resolvedUrl, title });
    if (!existing.committed && title?.trim()) existing.title = title.trim();
    activeBrowserTabId.value = existing.id;
    return existing;
  }

  function navigateActiveToUrl(rawUrl: string): string | undefined {
    const resolvedUrl = normalizeBrowserInput(rawUrl);
    if (!resolvedUrl) return undefined;
    const current = activeTab();
    if (!current) return openTab({ url: resolvedUrl })?.url;
    beginBrowserTabNavigation(
      current,
      resolvedUrl,
      resolvePlatformIdFromUrl(resolvedUrl),
      browserTabLabelFromUrl(resolvedUrl),
    );
    return resolvedUrl;
  }

  async function closeTab(tabId: string): Promise<void> {
    const target = findTab(tabId);
    clearBrowserCommitTimer(tabId);
    browserTabs.value = browserTabs.value.filter((tab) => tab.id !== tabId);
    if (activeBrowserTabId.value === tabId) activeBrowserTabId.value = null;
    if (target) persistBrowserSpaceTabs(target.spaceId);
    await closeSpaceBrowser(tabId).catch(() => undefined);
    clearMountedTabTracking(tabId);
  }

  async function reloadTab(tabId: string): Promise<void> {
    const target = findTab(tabId);
    if (!target) return;
    if (!target.committed) {
      Object.assign(target, { navSeq: target.navSeq + 1, loading: true });
      scheduleBrowserCommitReveal(target);
      return;
    }
    target.loading = true;
    await navigateSpaceBrowser({ tabId: target.id, action: "reload" });
  }

  async function navigateActive(action: SpaceBrowserAction): Promise<void> {
    const current = activeTab();
    if (!current) return;
    if (action === "reload") return reloadTab(current.id);
    if (action === "stop") {
      current.loading = false;
      current.committed = true;
      clearBrowserCommitTimer(current.id);
    }
    await navigateSpaceBrowser({ tabId: current.id, action });
  }

  function setActiveZoom(zoom: number): void {
    const current = activeTab();
    if (!current) return;
    const clamped = normalizeBrowserZoom(zoom);
    current.zoom = clamped;
    writeOriginZoom(current.url, clamped);
  }

  function setActiveUserAgent(userAgent: SpaceBrowserUserAgent): void {
    const current = activeTab();
    if (!current || current.userAgent === userAgent) return;
    Object.assign(current, { userAgent, navSeq: current.navSeq + 1, committed: false, loading: true });
    scheduleBrowserCommitReveal(current);
    persistBrowserSpaceTabs(current.spaceId);
  }

  const findInActive = async (query: string, forward: boolean) => {
    const tab = activeTab();
    if (tab) await findInSpaceBrowser({ tabId: tab.id, query, forward });
  };
  const clearFindInTab = (tabId: string) =>
    findInSpaceBrowser({ tabId, query: "", forward: true }).catch(() => undefined);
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
    tabs: browserTabs,
    activeTabId: activeBrowserTabId,
    activeTab,
    activateSpace,
    openPlatformTab,
    openUrlTab,
    navigateActiveToUrl,
    closeTab,
    reloadTab,
    navigateActive,
    setActiveZoom,
    setActiveUserAgent,
    findInActive,
    clearFindInTab,
    printActive: () => navigateActive("print"),
    clearActiveData: () => navigateActive("clear_data"),
    copyTabUrl,
    openTabInExternalBrowser,
    copyActiveUrl: () =>
      activeBrowserTabId.value ? copyTabUrl(activeBrowserTabId.value) : Promise.resolve(false),
    openActiveInExternalBrowser: () =>
      activeBrowserTabId.value ? openTabInExternalBrowser(activeBrowserTabId.value) : Promise.resolve(),
  };
}
