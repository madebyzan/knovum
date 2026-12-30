import pLimit from "p-limit";

import { loadDesktopStore, type DesktopKeyValueStore } from "./key-value-store";

const SETTINGS_FILE = "settings.json";
const serializeSettingsStore = pLimit(1);

/**
 * Serializes access to the shared desktop `settings.json` store through a single
 * queue so concurrent feature/foundation owners never race on `set`/`delete` + `save`.
 */
export function withSettingsStore<T>(operation: (store: DesktopKeyValueStore) => Promise<T>): Promise<T> {
  return serializeSettingsStore(async () => {
    const store = await loadDesktopStore(SETTINGS_FILE, { autoSave: false });
    return operation(store);
  });
}
