import { readStorageItem, writeStorageItem } from "../../../../../foundation/storage/local-storage";
import {
  DEFAULT_MARKMAP_LAYOUT_ID,
  DEFAULT_MARKMAP_THEME_ID,
  isKnovumMarkmapLayoutId,
  isKnovumMarkmapThemeId,
  type KnovumMarkmapLayoutId,
  type KnovumMarkmapThemeId,
} from "../../../model/mind-map/markmap-theme";

const MIND_MAP_VIEW_PREFS_KEY = "knovum.mindMap.viewPreferences";

/**
 * User-level visual preferences persisted in localStorage.
 * Ephemeral viewing state (zoom, pan, folds, selection, active tab mode) intentionally stays in memory.
 */
export interface MindMapViewPreferences {
  readonly layoutId: KnovumMarkmapLayoutId;
  readonly themeId: KnovumMarkmapThemeId;
}

const DEFAULT_PREFERENCES: MindMapViewPreferences = {
  layoutId: DEFAULT_MARKMAP_LAYOUT_ID,
  themeId: DEFAULT_MARKMAP_THEME_ID,
};

export function readMindMapViewPreferences(): MindMapViewPreferences {
  const raw = readStorageItem(MIND_MAP_VIEW_PREFS_KEY);
  if (!raw) return DEFAULT_PREFERENCES;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof MindMapViewPreferences, unknown>>;
    return {
      layoutId: isKnovumMarkmapLayoutId(parsed.layoutId) ? parsed.layoutId : DEFAULT_MARKMAP_LAYOUT_ID,
      themeId: isKnovumMarkmapThemeId(parsed.themeId) ? parsed.themeId : DEFAULT_MARKMAP_THEME_ID,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function writeMindMapViewPreferences(preferences: MindMapViewPreferences): void {
  writeStorageItem(MIND_MAP_VIEW_PREFS_KEY, JSON.stringify(preferences));
}
