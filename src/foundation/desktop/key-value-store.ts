import { LazyStore, type StoreOptions } from "@tauri-apps/plugin-store";

export function createDesktopStore(path: string, options?: StoreOptions): LazyStore {
  return new LazyStore(path, options);
}
