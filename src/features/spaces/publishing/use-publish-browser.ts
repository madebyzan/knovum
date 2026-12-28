import { ref } from "vue";

import { openExternalUrl } from "../../../foundation/desktop/opener";
import type { EmbeddedPublishBounds } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { getPlatformSpec } from "./destinations/catalog";
import {
  closeEmbeddedPublishBrowser,
  navigateEmbeddedPublishBrowser,
  openEmbeddedPublishBrowser,
  syncEmbeddedPublishBrowser,
} from "./publish-ipc";

export interface EmbeddedBrowserTab {
  id: string;
  platformId?: SocialPlatformId | undefined;
  title: string;
  url: string;
}

const tabs = ref<EmbeddedBrowserTab[]>([]);
const activeTabId = ref<string | null>(null);
let activatedTabId: string | null = null;

function normalizeInputUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  if (trimmed.includes(".") && !trimmed.includes(" ")) return `https://${trimmed}`;
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

function labelFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./u, "");
  } catch {
    return url.slice(0, 24);
  }
}

export function usePublishBrowser() {
  function activeTab(): EmbeddedBrowserTab | undefined {
    return tabs.value.find((tab) => tab.id === activeTabId.value);
  }

  async function hideAllTabs(bounds: EmbeddedPublishBounds): Promise<void> {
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
    };
    tab.url = resolvedUrl;
    if (!existing) tabs.value = [...tabs.value, tab];

    await hideAllTabs(bounds);
    activeTabId.value = tab.id;
    activatedTabId = tab.id;
    await openEmbeddedPublishBrowser({ tabId: tab.id, url: resolvedUrl, bounds });
    return tab;
  }

  async function openPlatformTab(
    platformId: SocialPlatformId,
    title: string,
    bounds: EmbeddedPublishBounds,
    customUrl?: string,
  ): Promise<EmbeddedBrowserTab> {
    const spec = getPlatformSpec(platformId);
    return openTab({ platformId, title, url: customUrl || spec.composeUrl }, bounds);
  }

  async function selectTab(tabId: string | null, bounds: EmbeddedPublishBounds): Promise<void> {
    if (tabId && tabId === activatedTabId) {
      activeTabId.value = tabId;
      return;
    }
    await hideAllTabs(bounds);
    activeTabId.value = tabId;
    if (!tabId) {
      activatedTabId = null;
      return;
    }
    const tab = tabs.value.find((t) => t.id === tabId);
    if (!tab) {
      activatedTabId = null;
      return;
    }
    activatedTabId = tab.id;
    await openEmbeddedPublishBrowser({ tabId: tab.id, url: tab.url, bounds });
  }

  async function closeTab(tabId: string): Promise<void> {
    await closeEmbeddedPublishBrowser(tabId).catch(() => undefined);
    if (activatedTabId === tabId) activatedTabId = null;
    tabs.value = tabs.value.filter((t) => t.id !== tabId);
    if (activeTabId.value === tabId) {
      activeTabId.value = tabs.value.at(-1)?.id ?? null;
    }
  }

  async function syncActiveBounds(bounds: EmbeddedPublishBounds, visible: boolean): Promise<void> {
    const current = activeTab();
    if (!current || !visible) {
      await hideAllTabs(bounds);
      return;
    }
    await syncEmbeddedPublishBrowser({ tabId: current.id, bounds, visible: true }).catch(() => undefined);
  }

  async function navigateActive(action: "back" | "forward" | "reload"): Promise<void> {
    const current = activeTab();
    if (!current) return;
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
    if (!current.platformId) current.title = labelFromUrl(resolvedUrl);
    await openEmbeddedPublishBrowser({ tabId: current.id, url: resolvedUrl, bounds });
  }

  async function openActiveInExternalBrowser(): Promise<void> {
    const current = activeTab();
    if (!current) return;
    await openExternalUrl(current.url);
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
    openActiveInExternalBrowser,
  };
}
