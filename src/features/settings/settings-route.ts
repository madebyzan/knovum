import { resolveSettingsPaneId, type SettingsPaneId } from "./navigation/settings-pane";

const DEFAULT_SETTINGS_PANE: SettingsPaneId = "appearance";

export function normalizeSettingsPaneQuery(value: unknown): {
  rawPane: string | undefined;
  pane: SettingsPaneId;
} {
  const candidate = Array.isArray(value) ? value[0] : value;
  const rawPane = typeof candidate === "string" ? candidate : undefined;
  return { rawPane, pane: resolveSettingsPaneId(rawPane) ?? DEFAULT_SETTINGS_PANE };
}
