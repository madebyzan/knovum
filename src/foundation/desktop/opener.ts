import { openUrl } from "@tauri-apps/plugin-opener";

import { normalizeError } from "../errors/app-error";

export async function openExternalUrl(url: string): Promise<void> {
  try {
    await openUrl(url);
  } catch (cause) {
    throw normalizeError(cause);
  }
}
