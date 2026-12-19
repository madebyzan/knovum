import { arch, locale, platform } from "@tauri-apps/plugin-os";

import { normalizeError } from "../errors/app-error";

export type HostPlatform = ReturnType<typeof platform>;
type HostArch = ReturnType<typeof arch>;

/** Whether the app runs on macOS, where Cmd is the primary modifier instead of Ctrl. */
export function isMac(): boolean {
  return platform() === "macos";
}

export function getHostPlatform(): HostPlatform {
  return platform();
}

export function getHostArch(): HostArch {
  return arch();
}

export async function loadHostLocale(): Promise<string | null> {
  try {
    return await locale();
  } catch (cause) {
    throw normalizeError(cause);
  }
}
