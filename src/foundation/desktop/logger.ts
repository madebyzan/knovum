import {
  error as tauriLogError,
  info as tauriLogInfo,
  warn as tauriLogWarn,
} from "@tauri-apps/plugin-log";

export function logDesktopInfo(message: string): Promise<void> {
  return tauriLogInfo(message);
}

export function logDesktopWarn(message: string): Promise<void> {
  return tauriLogWarn(message);
}

export function logDesktopError(message: string): Promise<void> {
  return tauriLogError(message);
}
