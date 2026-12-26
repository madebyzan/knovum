import { cloneDeep, isNil } from "es-toolkit";
import pLimit from "p-limit";
import { z } from "zod";

import { createDesktopStore } from "../desktop/key-value-store";
import { logDesktopError } from "../desktop/logger";
import { formatErrorDiagnostic } from "../errors/error-format";
import { invokeCommand } from "../ipc/invoke-command";
import {
  aiModelSettingsSchema,
  DEFAULT_AI_MODEL_SETTINGS,
  type AiModelSettings,
} from "./schema/model-settings";

const SETTINGS_FILE = "settings.json";
const SETTING_KEYS = { aiModels: "ai.models" } as const;
export const AI_SETTINGS_SCHEMA_VERSION = 1;
const settingsStore = createDesktopStore(SETTINGS_FILE, { autoSave: false });

const serialize = pLimit(1);

function decodeSetting<T>(raw: unknown, schema: z.ZodType<T>): T {
  return z
    .object({ schemaVersion: z.literal(AI_SETTINGS_SCHEMA_VERSION), value: schema })
    .strict()
    .parse(raw).value;
}
export function decodeAiModelSettings(raw: unknown): AiModelSettings {
  return decodeSetting(raw, aiModelSettingsSchema);
}
async function readSetting<T>(key: string, schema: z.ZodType<T>, defaultValue: T): Promise<T> {
  return serialize(async () => {
    const raw = await settingsStore.get<unknown>(key);
    if (isNil(raw)) return cloneDeep(defaultValue);
    return decodeSetting(raw, schema);
  });
}
function persistSetting<T>(key: string, value: T): Promise<void> {
  return serialize(async () => {
    await settingsStore.set(key, { schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value });
    await settingsStore.save();
  }).catch((error) => {
    void logDesktopError(`Integration settings mutation failed: ${formatErrorDiagnostic(error)}`);
    throw error;
  });
}

export function loadAiModelSettings() {
  return readSetting(SETTING_KEYS.aiModels, aiModelSettingsSchema, DEFAULT_AI_MODEL_SETTINGS);
}
export async function saveAiModelSettings(value: AiModelSettings) {
  const parsed = aiModelSettingsSchema.parse(value);
  await invokeCommand("plugin:ai|validate_model_settings", { settings: parsed });
  return persistSetting(SETTING_KEYS.aiModels, parsed);
}
export function resetAiModelSettings() {
  return persistSetting(SETTING_KEYS.aiModels, DEFAULT_AI_MODEL_SETTINGS);
}
