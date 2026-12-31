import { clamp } from "es-toolkit";

import { readStorageItem, writeStorageItem } from "../../../foundation/storage/local-storage";
import type { EmbeddedPublishBrowserUserAgent } from "../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUserAgent";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";

export const MIN_BROWSER_ZOOM = 0.25;
export const MAX_BROWSER_ZOOM = 2;
export const BROWSER_ZOOM_STEP = 0.1;

const ORIGIN_ZOOM_STORAGE_KEY = "knovum:publishing:browser:origin-zoom";
const SPACE_TABS_STORAGE_KEY = "knovum:publishing:browser:space-tabs";
const MAX_STORED_ORIGINS = 100;
const MAX_STORED_SPACES = 24;
const MAX_TABS_PER_SPACE = 12;

export interface PersistedBrowserTab {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly platformId?: SocialPlatformId | undefined;
  readonly userAgent: EmbeddedPublishBrowserUserAgent;
}

export function normalizeBrowserZoom(zoom: number): number {
  return Math.round(clamp(zoom, MIN_BROWSER_ZOOM, MAX_BROWSER_ZOOM) * 100) / 100;
}

export function extractHttpOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

function readJsonRecord(key: string): Record<string, unknown> {
  const raw = readStorageItem(key);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function readZoomMap(): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [origin, value] of Object.entries(readJsonRecord(ORIGIN_ZOOM_STORAGE_KEY))) {
    if (typeof value === "number" && Number.isFinite(value)) {
      result[origin] = normalizeBrowserZoom(value);
    }
  }
  return result;
}

export function readOriginZoom(rawUrl: string): number | undefined {
  const origin = extractHttpOrigin(rawUrl);
  return origin ? readZoomMap()[origin] : undefined;
}

export function writeOriginZoom(rawUrl: string, zoom: number): void {
  const origin = extractHttpOrigin(rawUrl);
  if (!origin || !Number.isFinite(zoom)) return;
  const normalized = normalizeBrowserZoom(zoom);
  const map = readZoomMap();
  delete map[origin];
  if (normalized !== 1) map[origin] = normalized;
  const entries = Object.entries(map);
  const trimmed =
    entries.length > MAX_STORED_ORIGINS ? Object.fromEntries(entries.slice(-MAX_STORED_ORIGINS)) : map;
  writeStorageItem(ORIGIN_ZOOM_STORAGE_KEY, JSON.stringify(trimmed));
}

function parsePersistedTab(raw: unknown): PersistedBrowserTab | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.id !== "string" || typeof item.url !== "string" || typeof item.title !== "string") {
    return null;
  }
  if (!extractHttpOrigin(item.url)) return null;
  return {
    id: item.id,
    url: item.url,
    title: item.title,
    platformId: typeof item.platformId === "string" ? (item.platformId as SocialPlatformId) : undefined,
    userAgent: item.userAgent === "mobile" ? "mobile" : "desktop",
  };
}

export function readPersistedSpaceBrowserTabs(spaceId: string): readonly PersistedBrowserTab[] {
  const entry = readJsonRecord(SPACE_TABS_STORAGE_KEY)[spaceId];
  if (!Array.isArray(entry)) return [];
  return entry
    .map(parsePersistedTab)
    .filter((tab): tab is PersistedBrowserTab => tab !== null)
    .slice(0, MAX_TABS_PER_SPACE);
}

export function writePersistedSpaceBrowserTabs(spaceId: string, tabs: readonly PersistedBrowserTab[]): void {
  if (!spaceId) return;
  const map = readJsonRecord(SPACE_TABS_STORAGE_KEY);
  delete map[spaceId];
  if (tabs.length > 0) {
    map[spaceId] = tabs.slice(0, MAX_TABS_PER_SPACE);
  }
  const entries = Object.entries(map);
  const trimmed =
    entries.length > MAX_STORED_SPACES ? Object.fromEntries(entries.slice(-MAX_STORED_SPACES)) : map;
  writeStorageItem(SPACE_TABS_STORAGE_KEY, JSON.stringify(trimmed));
}
