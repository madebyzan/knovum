import { open, type OpenDialogOptions } from "@tauri-apps/plugin-dialog";

export function openDesktopFileDialog(options?: OpenDialogOptions) {
  return open(options);
}
