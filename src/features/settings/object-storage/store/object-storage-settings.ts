import { isNil } from "es-toolkit";
import { z } from "zod";

import { withSettingsStore } from "../../../../foundation/desktop/settings-store";
import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import { deleteSecret } from "../../../../foundation/secrets/secret-store";
import type { ObjectStorageSettings } from "../../../../shared/contracts/generated/settings/ObjectStorageSettings";
import { objectStorageSettingsSchema } from "./schema/object-storage-settings";

const SETTINGS_KEY = "storage.objectStorage";
const SETTINGS_SCHEMA_VERSION = 1;

export const OBJECT_STORAGE_ACCESS_KEY_ID = "integrations.storage.object-storage.access-key-id";
export const OBJECT_STORAGE_SECRET_ACCESS_KEY = "integrations.storage.object-storage.secret-access-key";

export async function loadObjectStorageSettings(): Promise<ObjectStorageSettings | null> {
  const raw = await withSettingsStore((store) => store.get<unknown>(SETTINGS_KEY));
  if (isNil(raw)) return null;
  return z
    .object({ schemaVersion: z.literal(SETTINGS_SCHEMA_VERSION), value: objectStorageSettingsSchema })
    .strict()
    .parse(raw).value;
}

export async function saveObjectStorageSettings(settings: ObjectStorageSettings): Promise<void> {
  const parsed = objectStorageSettingsSchema.parse(settings);
  await invokeCommand("plugin:object-storage|validate_settings", { settings: parsed });
  await withSettingsStore(async (store) => {
    await store.set(SETTINGS_KEY, { schemaVersion: SETTINGS_SCHEMA_VERSION, value: parsed });
    await store.save();
  });
}

export async function clearObjectStorageSettings(): Promise<void> {
  await withSettingsStore(async (store) => {
    await store.delete(SETTINGS_KEY);
    await store.save();
  });
  await Promise.all([
    deleteSecret(OBJECT_STORAGE_ACCESS_KEY_ID),
    deleteSecret(OBJECT_STORAGE_SECRET_ACCESS_KEY),
  ]);
}

export function testObjectStorageConnection(): Promise<void> {
  return invokeCommand("plugin:object-storage|check_connection");
}
