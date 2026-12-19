import { getVersion } from "@tauri-apps/api/app";

import { normalizeError } from "../errors/app-error";

export async function loadAppVersion(): Promise<string> {
  try {
    return await getVersion();
  } catch (cause) {
    throw normalizeError(cause);
  }
}
