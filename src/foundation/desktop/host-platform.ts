import { arch, locale, platform } from "@tauri-apps/plugin-os";

/** Whether the app runs on macOS, where Cmd is the primary modifier instead of Ctrl. */
export function isMac(): boolean {
  return platform() === "macos";
}

export function hostPlatform(): ReturnType<typeof platform> {
  return platform();
}

export function hostArch(): ReturnType<typeof arch> {
  return arch();
}

export function hostLocale(): Promise<string | null> {
  return locale();
}
