import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "../../../../foundation/storage/local-storage";

const TERMS_STORAGE_KEY = "knovum.speech.terms";
const LEGACY_TERMS_PREFIX = "knovum:speech:terms:";
const MAX_STORED_PROJECTS = 50;

function readTermsMap(): Record<string, string> {
  const raw = readStorageItem(TERMS_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

function writeTermsMap(map: Record<string, string>): void {
  const entries = Object.entries(map);
  const bounded =
    entries.length > MAX_STORED_PROJECTS ? Object.fromEntries(entries.slice(-MAX_STORED_PROJECTS)) : map;
  writeStorageItem(TERMS_STORAGE_KEY, JSON.stringify(bounded));
}

export function readPreservedTerms(projectId: string): string {
  const map = readTermsMap();
  if (Object.hasOwn(map, projectId)) return map[projectId] ?? "";

  const legacyKey = `${LEGACY_TERMS_PREFIX}${projectId}`;
  const legacyValue = readStorageItem(legacyKey);
  if (legacyValue === null) return "";

  removeStorageItem(legacyKey);
  if (legacyValue.length > 0) writePreservedTerms(projectId, legacyValue);
  return legacyValue;
}

export function writePreservedTerms(projectId: string, value: string): void {
  const map = readTermsMap();
  delete map[projectId];
  if (value.length > 0) map[projectId] = value;
  writeTermsMap(map);
}
