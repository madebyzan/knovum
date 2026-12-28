import { z } from "zod";

const SETTINGS_PANE_IDS = [
  "account",
  "appearance",
  "notifications",
  "shortcuts",
  "aiRouting",
  "aiProviders",
  "localModels",
  "voices",
  "desktopAgents",
  "extensions",
  "localGateway",
  "usage",
  "backup",
  "objectStorage",
  "archivedSpaces",
  "about",
] as const;

export type SettingsPaneId = (typeof SETTINGS_PANE_IDS)[number];

const settingsPaneIdSchema = z.enum(SETTINGS_PANE_IDS);

export function resolveSettingsPaneId(value: unknown): SettingsPaneId | undefined {
  return settingsPaneIdSchema.safeParse(value).data;
}
