import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import type { CloudAccountSnapshot } from "../../shared/contracts/generated/settings/CloudAccountSnapshot";
import type { CloudBrowserAuthStart } from "../../shared/contracts/generated/settings/CloudBrowserAuthStart";
import type { CloudCampaignItem } from "../../shared/contracts/generated/settings/CloudCampaignItem";
import { invokeCommand } from "../ipc/invoke-command";
import { listenEvent } from "../ipc/listen-event";

export function fetchCloudAccountSnapshot(): Promise<CloudAccountSnapshot> {
  return invokeCommand<CloudAccountSnapshot>("plugin:cloud-account|fetch_snapshot");
}

export function startCloudBrowserAuth(): Promise<CloudBrowserAuthStart> {
  return invokeCommand<CloudBrowserAuthStart>("plugin:cloud-account|start_browser_auth");
}

export function completeCloudAuthCode(code: string): Promise<CloudAccountSnapshot> {
  return invokeCommand<CloudAccountSnapshot>("plugin:cloud-account|complete_auth_code", { code });
}

export function signOutCloudAccount(): Promise<void> {
  return invokeCommand<void>("plugin:cloud-account|sign_out");
}

export function revokeCloudDevice(deviceId: string): Promise<void> {
  return invokeCommand<void>("plugin:cloud-account|revoke_device", { deviceId });
}

export function fetchCloudCampaigns(tier?: string): Promise<CloudCampaignItem[]> {
  return invokeCommand<CloudCampaignItem[]>("plugin:cloud-account|fetch_campaigns", {
    tier: tier ?? null,
  });
}

export function listenCloudAccountChanged(handler: () => void): Promise<() => void> {
  return listenEvent(tauriEvents.cloudAccountChanged, () => handler());
}
