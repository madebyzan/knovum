import { ref } from "vue";

import type { SpaceBrowserOpenTab } from "../../../shared/contracts/generated/spaces/SpaceBrowserOpenTab";
import type { SpaceBrowserUpdate } from "../../../shared/contracts/generated/spaces/SpaceBrowserUpdate";
import type { SpaceBrowserUserAgent } from "../../../shared/contracts/generated/spaces/SpaceBrowserUserAgent";
import {
  extractHttpOrigin,
  readOriginZoom,
  writePersistedSpaceBrowserTabs,
} from "./browser-preferences";
import { browserTabLabelFromUrl, faviconUrlFromUrl, normalizeBrowserInput } from "./browser-url";

export interface SpaceBrowserTab {
  id: string;
  spaceId: string;
  title: string;
  url: string;
  navSeq: number;
  committed: boolean;
  loading?: boolean | undefined;
  faviconUrl?: string | undefined;
  zoom?: number | undefined;
  userAgent: SpaceBrowserUserAgent;
  canGoBack?: boolean | undefined;
  canGoForward?: boolean | undefined;
}

const COMMIT_REVEAL_TIMEOUT_MS = 2500;

export const browserTabs = ref<SpaceBrowserTab[]>([]);
export const activeBrowserTabId = ref<string | null>(null);

const commitTimers = new Map<string, ReturnType<typeof setTimeout>>();
let nextTabSeq = 0;

export function clearBrowserCommitTimer(tabId: string): void {
  const timer = commitTimers.get(tabId);
  if (timer !== undefined) {
    clearTimeout(timer);
    commitTimers.delete(tabId);
  }
}

export function scheduleBrowserCommitReveal(tab: SpaceBrowserTab): void {
  clearBrowserCommitTimer(tab.id);
  const expectedSeq = tab.navSeq;
  commitTimers.set(
    tab.id,
    setTimeout(() => {
      commitTimers.delete(tab.id);
      const current = browserTabs.value.find((item) => item.id === tab.id);
      if (current && current.navSeq === expectedSeq && !current.committed) {
        current.committed = true;
      }
    }, COMMIT_REVEAL_TIMEOUT_MS),
  );
}

export function persistBrowserSpaceTabs(spaceId: string): void {
  if (!spaceId) return;
  writePersistedSpaceBrowserTabs(
    spaceId,
    browserTabs.value
      .filter((tab) => tab.spaceId === spaceId)
      .map((tab) => ({
        id: tab.id,
        url: tab.url,
        title: tab.title,
        userAgent: tab.userAgent,
      })),
  );
}

function resolveNavigationZoom(prevUrl: string, nextUrl: string, prevZoom: number | undefined): number {
  const stored = readOriginZoom(nextUrl);
  if (stored !== undefined) return stored;
  const sameOrigin =
    extractHttpOrigin(prevUrl) !== null && extractHttpOrigin(prevUrl) === extractHttpOrigin(nextUrl);
  return sameOrigin ? (prevZoom ?? 1) : 1;
}

export function createBrowserTabRecord(options: {
  id?: string | undefined;
  spaceId: string;
  url: string;
  title?: string | undefined;
  userAgent?: SpaceBrowserUserAgent | undefined;
  loading?: boolean | undefined;
}): SpaceBrowserTab {
  return {
    id: options.id ?? `web-${Date.now()}-${++nextTabSeq}`,
    spaceId: options.spaceId,
    title: options.title || browserTabLabelFromUrl(options.url),
    url: options.url,
    navSeq: 1,
    committed: false,
    loading: options.loading ?? true,
    faviconUrl: faviconUrlFromUrl(options.url),
    zoom: readOriginZoom(options.url) ?? 1,
    userAgent: options.userAgent ?? "desktop",
  };
}

export function beginBrowserTabNavigation(
  tab: SpaceBrowserTab,
  resolvedUrl: string,
  title?: string,
): void {
  Object.assign(tab, {
    url: resolvedUrl,
    navSeq: tab.navSeq + 1,
    committed: false,
    loading: true,
    faviconUrl: faviconUrlFromUrl(resolvedUrl),
    zoom: resolveNavigationZoom(tab.url, resolvedUrl, tab.zoom),
    ...(title ? { title } : {}),
  });
  scheduleBrowserCommitReveal(tab);
  persistBrowserSpaceTabs(tab.spaceId);
}

function applyBrowserUrlUpdate(tab: SpaceBrowserTab, rawUrl: string | null | undefined): boolean {
  const nextUrl = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!nextUrl || nextUrl === tab.url) return false;
  Object.assign(tab, {
    url: nextUrl,
    faviconUrl: faviconUrlFromUrl(nextUrl),
    zoom: resolveNavigationZoom(tab.url, nextUrl, tab.zoom),
  });
  return true;
}

function applyBrowserTitleUpdate(tab: SpaceBrowserTab, rawTitle: string | null | undefined): boolean {
  const nextTitle = typeof rawTitle === "string" ? rawTitle.trim() : "";
  if (!nextTitle) return false;
  const changed = nextTitle !== tab.title;
  tab.title = nextTitle;
  tab.committed = true;
  clearBrowserCommitTimer(tab.id);
  return changed;
}

function applyBrowserLoadingUpdate(tab: SpaceBrowserTab, loading: boolean | null | undefined): void {
  if (typeof loading !== "boolean") return;
  tab.loading = loading;
  if (!loading) {
    tab.committed = true;
    clearBrowserCommitTimer(tab.id);
  }
}

export function applyBrowserUpdateEvent(update: SpaceBrowserUpdate): void {
  const tab = browserTabs.value.find((item) => item.id === update.tabId);
  if (!tab) return;
  const urlChanged = applyBrowserUrlUpdate(tab, update.url);
  if (typeof update.canGoBack === "boolean") tab.canGoBack = update.canGoBack;
  if (typeof update.canGoForward === "boolean") tab.canGoForward = update.canGoForward;
  const titleChanged = applyBrowserTitleUpdate(tab, update.title);
  applyBrowserLoadingUpdate(tab, update.loading);
  if (urlChanged || titleChanged) persistBrowserSpaceTabs(tab.spaceId);
}

export function applyBrowserOpenTabEvent(
  payload: SpaceBrowserOpenTab,
  fallbackSpaceId: string,
): void {
  const resolvedUrl = normalizeBrowserInput(payload.url);
  if (!resolvedUrl) return;
  const sourceTab = browserTabs.value.find((item) => item.id === payload.sourceTabId);
  const tab = createBrowserTabRecord({
    spaceId: sourceTab?.spaceId ?? fallbackSpaceId,
    url: resolvedUrl,
    userAgent: sourceTab?.userAgent ?? "desktop",
  });
  browserTabs.value = [...browserTabs.value, tab];
  activeBrowserTabId.value = tab.id;
  scheduleBrowserCommitReveal(tab);
  persistBrowserSpaceTabs(tab.spaceId);
}
