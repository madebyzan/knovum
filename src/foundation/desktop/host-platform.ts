import { platform } from "@tauri-apps/plugin-os";

/** Whether the app runs on macOS, where Cmd is the primary modifier instead of Ctrl. */
export function isMac(): boolean {
  return platform() === "macos";
}
