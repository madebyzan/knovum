import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import { listenEvent } from "../../../foundation/ipc/listen-event";
import { tauriEvents } from "../../../shared/contracts/generated/core/tauri-events";
import type { FindInSpaceBrowserRequest } from "../../../shared/contracts/generated/spaces/FindInSpaceBrowserRequest";
import type { NavigateSpaceBrowserRequest } from "../../../shared/contracts/generated/spaces/NavigateSpaceBrowserRequest";
import type { OpenSpaceBrowserRequest } from "../../../shared/contracts/generated/spaces/OpenSpaceBrowserRequest";
import type { SetSpaceBrowserZoomRequest } from "../../../shared/contracts/generated/spaces/SetSpaceBrowserZoomRequest";
import type { SpaceBrowserDownload } from "../../../shared/contracts/generated/spaces/SpaceBrowserDownload";
import type { SpaceBrowserOpenTab } from "../../../shared/contracts/generated/spaces/SpaceBrowserOpenTab";
import type { SpaceBrowserUpdate } from "../../../shared/contracts/generated/spaces/SpaceBrowserUpdate";
import type { SyncSpaceBrowserRequest } from "../../../shared/contracts/generated/spaces/SyncSpaceBrowserRequest";

export function openSpaceBrowser(request: OpenSpaceBrowserRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|open_space_browser", { request });
}

export function syncSpaceBrowser(request: SyncSpaceBrowserRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|sync_space_browser", { request });
}

export function captureSpaceBrowserSnapshot(tabId: string): Promise<string | null> {
  return invokeCommand<string | null>("plugin:spaces|capture_space_browser_snapshot", { tabId });
}

export function navigateSpaceBrowser(request: NavigateSpaceBrowserRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|navigate_space_browser", { request });
}

export function closeSpaceBrowser(tabId: string): Promise<void> {
  return invokeCommand<void>("plugin:spaces|close_space_browser", { tabId });
}

export function setSpaceBrowserZoom(request: SetSpaceBrowserZoomRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|set_space_browser_zoom", { request });
}

export function findInSpaceBrowser(request: FindInSpaceBrowserRequest): Promise<void> {
  return invokeCommand<void>("plugin:spaces|find_in_space_browser", { request });
}

export function listenSpaceBrowserUpdates(
  handler: (update: SpaceBrowserUpdate) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.spaceBrowserUpdated, handler);
}

export function listenSpaceBrowserOpenTab(
  handler: (payload: SpaceBrowserOpenTab) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.spaceBrowserOpenTab, handler);
}

export function listenSpaceBrowserDownload(
  handler: (payload: SpaceBrowserDownload) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.spaceBrowserDownload, handler);
}
