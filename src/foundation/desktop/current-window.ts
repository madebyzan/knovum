import { getCurrentWindow, type Theme } from "@tauri-apps/api/window";

import type { UnlistenFn } from "../ipc/listen-event";

export type DesktopWindowTheme = Theme;

interface DesktopWindowCloseEvent {
  preventDefault(): void;
}

export function getCurrentWindowTheme(): Promise<DesktopWindowTheme | null> {
  return getCurrentWindow().theme();
}

export function listenCurrentWindowThemeChanged(
  handler: (theme: DesktopWindowTheme) => void,
): Promise<UnlistenFn> {
  return getCurrentWindow().onThemeChanged(({ payload }) => handler(payload));
}

export function setCurrentWindowTheme(theme: DesktopWindowTheme | null): Promise<void> {
  return getCurrentWindow().setTheme(theme);
}

export function startCurrentWindowDragging(): Promise<void> {
  return getCurrentWindow().startDragging();
}

export function listenCurrentWindowCloseRequested(
  handler: (event: DesktopWindowCloseEvent) => void | Promise<void>,
): Promise<UnlistenFn> {
  return getCurrentWindow().onCloseRequested(handler);
}

export function closeCurrentWindow(): Promise<void> {
  return getCurrentWindow().close();
}
