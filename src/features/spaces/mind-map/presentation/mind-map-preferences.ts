import { readStorageItem, writeStorageItem } from "../../../../foundation/storage/local-storage";
import {
  DEFAULT_MIND_MAP_LAYOUT_ID,
  DEFAULT_MIND_MAP_THEME_ID,
  isMindMapLayoutId,
  isMindMapThemeId,
  type MindMapLayoutId,
  type MindMapThemeId,
} from "../../model/mind-map/theme";

const MIND_MAP_VIEW_PREFS_KEY = "knovum.mindMap.viewPreferences";

/**
 * User-level visual preferences persisted in localStorage.
 * Ephemeral viewing state (zoom, pan, folds, selection, active tab mode) intentionally stays in memory.
 */
export interface MindMapViewPreferences {
  readonly layoutId: MindMapLayoutId;
  readonly themeId: MindMapThemeId;
}

const DEFAULT_PREFERENCES: MindMapViewPreferences = {
  layoutId: DEFAULT_MIND_MAP_LAYOUT_ID,
  themeId: DEFAULT_MIND_MAP_THEME_ID,
};

export function readMindMapViewPreferences(): MindMapViewPreferences {
  const raw = readStorageItem(MIND_MAP_VIEW_PREFS_KEY);
  if (!raw) return DEFAULT_PREFERENCES;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof MindMapViewPreferences, unknown>>;
    return {
      layoutId: isMindMapLayoutId(parsed.layoutId) ? parsed.layoutId : DEFAULT_MIND_MAP_LAYOUT_ID,
      themeId: isMindMapThemeId(parsed.themeId) ? parsed.themeId : DEFAULT_MIND_MAP_THEME_ID,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function writeMindMapViewPreferences(preferences: MindMapViewPreferences): void {
  writeStorageItem(MIND_MAP_VIEW_PREFS_KEY, JSON.stringify(preferences));
}
