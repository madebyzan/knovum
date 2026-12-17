import { open, save, type OpenDialogOptions, type SaveDialogOptions } from "@tauri-apps/plugin-dialog";

import { normalizeError } from "../errors/app-error";

export async function openDesktopFileDialog(options?: OpenDialogOptions) {
  try {
    return await open(options);
  } catch (cause) {
    throw normalizeError(cause);
  }
}

export async function saveDesktopFileDialog(options?: SaveDialogOptions) {
  try {
    return await save(options);
  } catch (cause) {
    throw normalizeError(cause);
  }
}
