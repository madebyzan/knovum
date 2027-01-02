import { getExtensionVersion, isNewerVersion } from "./client";

const AUTO_RELOAD_TARGET_KEY = "knovumAutoReloadTarget";

async function readAttemptedTarget(): Promise<string | undefined> {
  const stored = await chrome.storage.local.get(AUTO_RELOAD_TARGET_KEY);
  const value = stored[AUTO_RELOAD_TARGET_KEY];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export async function wasAutoReloadAttempted(desktopVersion: string): Promise<boolean> {
  return (await readAttemptedTarget()) === desktopVersion;
}

/**
 * Silently reloads the unpacked companion extension when Knovum Desktop has synced a newer
 * version on disk and no publish or metrics job is currently running. Persists the attempted
 * target version before reloading so a manually-loaded custom folder can never enter a loop.
 */
export async function reloadExtensionIfUpdateReady(
  desktopVersion: string | undefined,
  isBusy: () => boolean,
): Promise<boolean> {
  if (!desktopVersion || !isNewerVersion(desktopVersion, getExtensionVersion())) {
    await chrome.storage.local.remove(AUTO_RELOAD_TARGET_KEY);
    return false;
  }
  if (isBusy()) return false;
  if ((await readAttemptedTarget()) === desktopVersion) return false;
  await chrome.storage.local.set({ [AUTO_RELOAD_TARGET_KEY]: desktopVersion });
  chrome.runtime.reload();
  return true;
}
