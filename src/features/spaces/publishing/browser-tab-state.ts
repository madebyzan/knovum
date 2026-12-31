import { ref } from "vue";

import type { EmbeddedPublishBrowserOpenTab } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserOpenTab";
import type { EmbeddedPublishBrowserUpdate } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUpdate";
import type { EmbeddedPublishBrowserUserAgent } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUserAgent";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import {
  extractHttpOrigin,
  readOriginZoom,
  writePersistedSpaceBrowserTabs,
} from "./browser-preferences";
import { browserTabLabelFromUrl, faviconUrlFromUrl, normalizeBrowserInput } from "./browser-url";
import { resolvePlatformIdFromUrl } from "./destinations/catalog";

export interface EmbeddedBrowserTab {
  id: string;
  spaceId: string;
  platformId?: SocialPlatformId | undefined;
  title: string;
  url: string;
  navSeq: number;
  committed: boolean;
  loading?: boolean | undefined;
  faviconUrl?: string | undefined;
  zoom?: number | undefined;
  userAgent: EmbeddedPublishBrowserUserAgent;
  canGoBack?: boolean | undefined;
  canGoForward?: boolean | undefined;
}

const COMMIT_REVEAL_TIMEOUT_MS = 2500;

export const browserTabs = ref<EmbeddedBrowserTab[]>([]);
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

export function scheduleBrowserCommitReveal(tab: EmbeddedBrowserTab): void {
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
        platformId: tab.platformId,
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
  platformId?: SocialPlatformId | undefined;
  title?: string | undefined;
  userAgent?: EmbeddedPublishBrowserUserAgent | undefined;
  loading?: boolean | undefined;
}): EmbeddedBrowserTab {
  return {
    id: options.id ?? `web-${Date.now()}-${++nextTabSeq}`,
    spaceId: options.spaceId,
    platformId: options.platformId,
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
  tab: EmbeddedBrowserTab,
  resolvedUrl: string,
  platformId: SocialPlatformId | undefined,
  title?: string,
): void {
  Object.assign(tab, {
    url: resolvedUrl,
    platformId,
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

export function applyBrowserUpdateEvent(update: EmbeddedPublishBrowserUpdate): void {
  const tab = browserTabs.value.find((item) => item.id === update.tabId);
  if (!tab) return;
  let dirty = false;
  if (typeof update.url === "string" && update.url.trim()) {
    const nextUrl = update.url.trim();
    if (nextUrl !== tab.url) {
      Object.assign(tab, {
        url: nextUrl,
        platformId: resolvePlatformIdFromUrl(nextUrl),
        faviconUrl: faviconUrlFromUrl(nextUrl),
        zoom: resolveNavigationZoom(tab.url, nextUrl, tab.zoom),
      });
      dirty = true;
    }
  }
  if (typeof update.canGoBack === "boolean") tab.canGoBack = update.canGoBack;
  if (typeof update.canGoForward === "boolean") tab.canGoForward = update.canGoForward;
  if (typeof update.title === "string" && update.title.trim()) {
    const nextTitle = update.title.trim();
    if (nextTitle !== tab.title) dirty = true;
    tab.title = nextTitle;
    tab.committed = true;
    clearBrowserCommitTimer(tab.id);
  }
  if (typeof update.loading === "boolean") {
    tab.loading = update.loading;
    if (!update.loading) {
      tab.committed = true;
      clearBrowserCommitTimer(tab.id);
    }
  }
  if (dirty) persistBrowserSpaceTabs(tab.spaceId);
}

export function applyBrowserOpenTabEvent(
  payload: EmbeddedPublishBrowserOpenTab,
  fallbackSpaceId: string,
): void {
  const resolvedUrl = normalizeBrowserInput(payload.url);
  if (!resolvedUrl) return;
  const sourceTab = browserTabs.value.find((item) => item.id === payload.sourceTabId);
  const tab = createBrowserTabRecord({
    spaceId: sourceTab?.spaceId ?? fallbackSpaceId,
    url: resolvedUrl,
    platformId: resolvePlatformIdFromUrl(resolvedUrl),
    userAgent: sourceTab?.userAgent ?? "desktop",
  });
  browserTabs.value = [...browserTabs.value, tab];
  activeBrowserTabId.value = tab.id;
  scheduleBrowserCommitReveal(tab);
  persistBrowserSpaceTabs(tab.spaceId);
}
