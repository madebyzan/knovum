import { ref } from "vue";

import { openExternalUrl } from "../../../foundation/desktop/opener";
import type { EmbeddedPublishBounds } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import type { PublishDispatchPayload } from "../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "./destinations/catalog";
import {
  closeEmbeddedPublishBrowser,
  fillEmbeddedPublishBrowser,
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

export interface ActiveDraftFillSnapshot {
  platformId: SocialPlatformId;
  payload: PublishDispatchPayload;
  assets: StagedPublishAsset[];
}

const tabs = ref<EmbeddedBrowserTab[]>([]);
const activeTabId = ref<string | null>(null);
const lastFillSnapshot = ref<ActiveDraftFillSnapshot | null>(null);
const filling = ref(false);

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

export function setLatestPublishFillSnapshot(snapshot: ActiveDraftFillSnapshot | null): void {
  lastFillSnapshot.value = snapshot;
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
    await hideAllTabs(bounds);
    activeTabId.value = tabId;
    if (!tabId) return;
    const tab = tabs.value.find((t) => t.id === tabId);
    if (!tab) return;
    await openEmbeddedPublishBrowser({ tabId: tab.id, url: tab.url, bounds });
  }

  async function closeTab(tabId: string, bounds: EmbeddedPublishBounds): Promise<void> {
    await closeEmbeddedPublishBrowser(tabId).catch(() => undefined);
    tabs.value = tabs.value.filter((t) => t.id !== tabId);
    if (activeTabId.value === tabId) {
      const next = tabs.value.at(-1)?.id ?? null;
      await selectTab(next, bounds);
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

  async function fillActiveTab(override?: ActiveDraftFillSnapshot): Promise<boolean> {
    const current = activeTab();
    const snap = override ?? lastFillSnapshot.value;
    if (!current || !snap) return false;
    const targetPlatform = current.platformId ?? snap.platformId;
    filling.value = true;
    try {
      await fillEmbeddedPublishBrowser({
        tabId: current.id,
        platformId: targetPlatform,
        payload: snap.payload,
        approvedAssets: snap.assets,
      });
      return true;
    } finally {
      filling.value = false;
    }
  }

  async function openActiveInExternalBrowser(): Promise<void> {
    const current = activeTab();
    if (!current) return;
    await openExternalUrl(current.url);
  }

  return {
    tabs,
    activeTabId,
    lastFillSnapshot,
    filling,
    activeTab,
    openTab,
    openPlatformTab,
    selectTab,
    closeTab,
    syncActiveBounds,
    hideAllTabs,
    navigateActive,
    navigateActiveToUrl,
    fillActiveTab,
    openActiveInExternalBrowser,
  };
}
