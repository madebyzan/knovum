import { readFile } from "@tauri-apps/plugin-fs";

import { normalizeError } from "../errors/app-error";

export async function readDesktopFile(path: string): Promise<Uint8Array> {
  try {
    return await readFile(path);
  } catch (cause) {
    throw normalizeError(cause);
  }
}
