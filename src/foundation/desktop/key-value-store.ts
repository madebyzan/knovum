import { LazyStore, load } from "@tauri-apps/plugin-store";

import { normalizeError } from "../errors/app-error";

interface DesktopStoreOptions {
  autoSave?: boolean | number;
}

export interface DesktopKeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  save(): Promise<void>;
}

export function createDesktopStore(path: string, options?: DesktopStoreOptions): DesktopKeyValueStore {
  return new LazyStore(path, options);
}

export async function loadDesktopStore(
  path: string,
  options?: DesktopStoreOptions,
): Promise<DesktopKeyValueStore> {
  try {
    return await load(path, options);
  } catch (cause) {
    throw normalizeError(cause);
  }
}
