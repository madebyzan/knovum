import { onScopeDispose } from "vue";

import { writeDesktopClipboardText } from "../../../foundation/desktop/clipboard";
import { openExternalUrl } from "../../../foundation/desktop/opener";
import type { SpaceBrowserAction } from "../../../shared/contracts/generated/spaces/SpaceBrowserAction";
import type { SpaceBrowserDownload } from "../../../shared/contracts/generated/spaces/SpaceBrowserDownload";
import type { SpaceBrowserUserAgent } from "../../../shared/contracts/generated/spaces/SpaceBrowserUserAgent";
import { closeSpaceBrowser, findInSpaceBrowser, navigateSpaceBrowser } from "./browser-ipc";
import {
  normalizeBrowserZoom,
  readPersistedSpaceBrowserTabs,
  writeOriginZoom,
} from "./browser-preferences";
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
  type SpaceBrowserTab,
} from "./browser-tab-state";
import { browserTabLabelFromUrl, normalizeBrowserInput } from "./browser-url";

export type { SpaceBrowserTab } from "./browser-tab-state";

export interface SpaceWebsiteEntry {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly host: string;
  readonly faviconUrl?: string | undefined;
}

const hydratedSpaces = new Set<string>();
let currentSpaceId = "";

const findTab = (tabId: string): SpaceBrowserTab | undefined =>
  browserTabs.value.find((tab) => tab.id === tabId);

const activeTab = (): SpaceBrowserTab | undefined =>
  activeBrowserTabId.value ? findTab(activeBrowserTabId.value) : undefined;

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

function createAndActivateTab(resolvedUrl: string, title?: string): SpaceBrowserTab {
  const created = createBrowserTabRecord({ spaceId: currentSpaceId, url: resolvedUrl, title });
  browserTabs.value = [...browserTabs.value, created];
  activeBrowserTabId.value = created.id;
  scheduleBrowserCommitReveal(created);
  persistBrowserSpaceTabs(created.spaceId);
  return created;
}

function openUrlTab(rawUrl: string, title?: string): SpaceBrowserTab | undefined {
  const resolvedUrl = normalizeBrowserInput(rawUrl);
  if (!resolvedUrl) return undefined;
  const existing = browserTabs.value.find((tab) => tab.spaceId === currentSpaceId && tab.url === resolvedUrl);
  if (!existing) return createAndActivateTab(resolvedUrl, title);
  if (!existing.committed && title?.trim()) existing.title = title.trim();
  activeBrowserTabId.value = existing.id;
  return existing;
}

function navigateActiveToUrl(rawUrl: string): string | undefined {
  const resolvedUrl = normalizeBrowserInput(rawUrl);
  if (!resolvedUrl) return undefined;
  const current = activeTab();
  if (!current) return createAndActivateTab(resolvedUrl).url;
  beginBrowserTabNavigation(current, resolvedUrl, browserTabLabelFromUrl(resolvedUrl));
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

async function findInActive(query: string, forward: boolean): Promise<void> {
  const tab = activeTab();
  if (tab) await findInSpaceBrowser({ tabId: tab.id, query, forward });
}

const clearFindInTab = (tabId: string) =>
  findInSpaceBrowser({ tabId, query: "", forward: true }).catch(() => undefined);

async function copyTabUrl(tabId: string): Promise<boolean> {
  const tab = findTab(tabId);
  if (!tab) return false;
  await writeDesktopClipboardText(tab.url);
  return true;
}

async function openTabInExternalBrowser(tabId: string): Promise<void> {
  const tab = findTab(tabId);
  if (tab) await openExternalUrl(tab.url);
}

const printActive = () => navigateActive("print");
const clearActiveData = () => navigateActive("clear_data");
const copyActiveUrl = () =>
  activeBrowserTabId.value ? copyTabUrl(activeBrowserTabId.value) : Promise.resolve(false);
const openActiveInExternalBrowser = () =>
  activeBrowserTabId.value ? openTabInExternalBrowser(activeBrowserTabId.value) : Promise.resolve();

const spaceBrowserApi = {
  tabs: browserTabs,
  activeTabId: activeBrowserTabId,
  activeTab,
  activateSpace,
  openUrlTab,
  navigateActiveToUrl,
  closeTab,
  reloadTab,
  navigateActive,
  setActiveZoom,
  setActiveUserAgent,
  findInActive,
  clearFindInTab,
  printActive,
  clearActiveData,
  copyTabUrl,
  openTabInExternalBrowser,
  copyActiveUrl,
  openActiveInExternalBrowser,
} as const;

export function mountBrowserRuntimeListeners(
  onDownload?: (payload: SpaceBrowserDownload) => void,
): void {
  const release = retainBrowserRuntimeListeners({
    onUpdate: applyBrowserUpdateEvent,
    onOpenTab: (payload) => applyBrowserOpenTabEvent(payload, currentSpaceId),
    ...(onDownload ? { onDownload } : {}),
  });
  onScopeDispose(release);
}

export function useSpaceBrowser() {
  return spaceBrowserApi;
}
