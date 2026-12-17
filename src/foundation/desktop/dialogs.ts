import { open, save, type OpenDialogOptions, type SaveDialogOptions } from "@tauri-apps/plugin-dialog";

export function openDesktopFileDialog(options?: OpenDialogOptions) {
  return open(options);
}

export function saveDesktopFileDialog(options?: SaveDialogOptions) {
  return save(options);
}
