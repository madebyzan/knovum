import type { DesktopNotificationAlert } from "../../shared/contracts/generated/core/DesktopNotificationAlert";
import type { DesktopNotificationPermission } from "../../shared/contracts/generated/core/DesktopNotificationPermission";
import type { DesktopNotificationTarget } from "../../shared/contracts/generated/core/DesktopNotificationTarget";
import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import { invokeCommand } from "../ipc/invoke-command";
import { listenEvent } from "../ipc/listen-event";

export function getNotificationPermission(): Promise<DesktopNotificationPermission> {
  return invokeCommand<DesktopNotificationPermission>("plugin:desktop|get_notification_permission");
}

export function requestNotificationPermission(): Promise<DesktopNotificationPermission> {
  return invokeCommand<DesktopNotificationPermission>("plugin:desktop|request_notification_permission");
}

export function sendTestNotification(): Promise<void> {
  return invokeCommand<void>("plugin:desktop|send_test_notification");
}

export function openNotificationSettings(): Promise<void> {
  return invokeCommand<void>("plugin:desktop|open_notification_settings");
}

export function setDesktopActiveSpace(spaceId: string | null): Promise<void> {
  return invokeCommand<void>("plugin:desktop|set_active_space", { spaceId });
}

export function listenNotificationNavigate(
  handler: (target: DesktopNotificationTarget) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.notificationNavigate, handler);
}

export function listenNotificationAlert(
  handler: (alert: DesktopNotificationAlert) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.notificationAlert, handler);
}
