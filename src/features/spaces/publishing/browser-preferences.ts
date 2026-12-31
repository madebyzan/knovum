import { clamp } from "es-toolkit";

import { readStorageItem, writeStorageItem } from "../../../foundation/storage/local-storage";

const ORIGIN_ZOOM_STORAGE_KEY = "knovum:publishing:browser:origin-zoom";
const MAX_STORED_ORIGINS = 100;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2;

function extractOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

function readZoomMap(): Record<string, number> {
  const raw = readStorageItem(ORIGIN_ZOOM_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, number> = {};
    for (const [origin, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        result[origin] = Math.round(clamp(value, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeZoomMap(map: Record<string, number>): void {
  const entries = Object.entries(map);
  const trimmed =
    entries.length > MAX_STORED_ORIGINS ? Object.fromEntries(entries.slice(-MAX_STORED_ORIGINS)) : map;
  writeStorageItem(ORIGIN_ZOOM_STORAGE_KEY, JSON.stringify(trimmed));
}

export function readOriginZoom(rawUrl: string): number | undefined {
  const origin = extractOrigin(rawUrl);
  if (!origin) return undefined;
  return readZoomMap()[origin];
}

export function writeOriginZoom(rawUrl: string, zoom: number): void {
  const origin = extractOrigin(rawUrl);
  if (!origin || !Number.isFinite(zoom)) return;
  const normalized = Math.round(clamp(zoom, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
  const map = readZoomMap();
  delete map[origin];
  if (normalized !== 1) map[origin] = normalized;
  writeZoomMap(map);
}
