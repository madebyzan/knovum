import { error as tauriLogError } from "@tauri-apps/plugin-log";

export function logDesktopError(message: string): Promise<void> {
  return tauriLogError(message);
}
