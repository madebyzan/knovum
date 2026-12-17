import { readFile } from "@tauri-apps/plugin-fs";

export function readDesktopFile(path: string): Promise<Uint8Array> {
  return readFile(path);
}
