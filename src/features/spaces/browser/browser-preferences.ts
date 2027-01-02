import { clamp } from "es-toolkit";
import { z } from "zod";

import { readStorageItem, writeStorageItem } from "../../../foundation/storage/local-storage";
import type { SpaceBrowserUserAgent } from "../../../shared/contracts/generated/spaces/SpaceBrowserUserAgent";

export const MIN_BROWSER_ZOOM = 0.25;
export const MAX_BROWSER_ZOOM = 2;
export const BROWSER_ZOOM_STEP = 0.1;

const ORIGIN_ZOOM_STORAGE_KEY = "knovum:space:browser:origin-zoom";
const SPACE_TABS_STORAGE_KEY = "knovum:space:browser:space-tabs";
const MAX_STORED_ORIGINS = 100;
const MAX_STORED_SPACES = 24;
const MAX_TABS_PER_SPACE = 12;

export interface PersistedBrowserTab {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly userAgent: SpaceBrowserUserAgent;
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

const jsonRecordSchema = z.record(z.string(), z.unknown());
const zoomValueSchema = z.number().refine(Number.isFinite).transform(normalizeBrowserZoom);
const persistedBrowserTabSchema: z.ZodType<PersistedBrowserTab> = z.object({
  id: z.string(),
  url: z.string().refine((url) => extractHttpOrigin(url) !== null),
  title: z.string(),
  userAgent: z.enum(["desktop", "mobile"]).catch("desktop"),
});

function readJsonRecord(key: string): Record<string, unknown> {
  const raw = readStorageItem(key);
  if (!raw) return {};
  try {
    const parsed = jsonRecordSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function readZoomMap(): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [origin, value] of Object.entries(readJsonRecord(ORIGIN_ZOOM_STORAGE_KEY))) {
    const parsed = zoomValueSchema.safeParse(value);
    if (parsed.success) result[origin] = parsed.data;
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

export function readPersistedSpaceBrowserTabs(spaceId: string): readonly PersistedBrowserTab[] {
  const entry = readJsonRecord(SPACE_TABS_STORAGE_KEY)[spaceId];
  if (!Array.isArray(entry)) return [];
  return entry
    .flatMap((item) => {
      const parsed = persistedBrowserTabSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    })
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
