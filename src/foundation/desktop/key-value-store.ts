import { LazyStore, load, type StoreOptions } from "@tauri-apps/plugin-store";

export interface DesktopKeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  save(): Promise<void>;
}

export function createDesktopStore(path: string, options?: StoreOptions): DesktopKeyValueStore {
  return new LazyStore(path, options);
}

export function loadDesktopStore(path: string, options?: StoreOptions): Promise<DesktopKeyValueStore> {
  return load(path, options);
}
