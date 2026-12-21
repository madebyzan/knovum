import type { DesktopTaskNavigation } from "../../shared/contracts/generated/core/DesktopTaskNavigation";
import type { DesktopTaskNotificationEvent } from "../../shared/contracts/generated/core/DesktopTaskNotificationEvent";
import type { NotificationPermissionStatus } from "../../shared/contracts/generated/core/NotificationPermissionStatus";
import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import { invokeCommand } from "../ipc/invoke-command";
import { listenEvent } from "../ipc/listen-event";

export function getTaskNotificationPermission(): Promise<NotificationPermissionStatus> {
  return invokeCommand<NotificationPermissionStatus>("plugin:desktop|get_task_notification_permission");
}

export function requestTaskNotificationPermission(): Promise<NotificationPermissionStatus> {
  return invokeCommand<NotificationPermissionStatus>("plugin:desktop|request_task_notification_permission");
}

export function sendTestTaskNotification(): Promise<void> {
  return invokeCommand<void>("plugin:desktop|send_test_task_notification");
}

export function openNotificationSettings(): Promise<void> {
  return invokeCommand<void>("plugin:desktop|open_notification_settings");
}

export function setNotificationActiveSpace(spaceId: string | null): Promise<void> {
  return invokeCommand<void>("plugin:desktop|set_notification_active_space", { spaceId });
}

export function listenTaskNotificationActivated(
  handler: (navigation: DesktopTaskNavigation) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.desktopTaskNotificationActivated, handler);
}

export function listenTaskNotificationInApp(
  handler: (event: DesktopTaskNotificationEvent) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.desktopTaskNotificationInApp, handler);
}
