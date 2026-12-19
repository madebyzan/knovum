import { getCurrentWindow, type Theme } from "@tauri-apps/api/window";

import { normalizeError } from "../errors/app-error";
import type { UnlistenFn } from "../ipc/listen-event";

export type DesktopWindowTheme = Theme;

interface DesktopWindowCloseEvent {
  preventDefault(): void;
}

async function runWindowAction<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (cause) {
    throw normalizeError(cause);
  }
}

export function loadCurrentWindowTheme(): Promise<DesktopWindowTheme | null> {
  return runWindowAction(() => getCurrentWindow().theme());
}

export function listenCurrentWindowThemeChanged(
  handler: (theme: DesktopWindowTheme) => void,
): Promise<UnlistenFn> {
  return runWindowAction(() => getCurrentWindow().onThemeChanged(({ payload }) => handler(payload)));
}

export function setCurrentWindowTheme(theme: DesktopWindowTheme | null): Promise<void> {
  return runWindowAction(() => getCurrentWindow().setTheme(theme));
}

export function startCurrentWindowDragging(): Promise<void> {
  return runWindowAction(() => getCurrentWindow().startDragging());
}

export function listenCurrentWindowCloseRequested(
  handler: (event: DesktopWindowCloseEvent) => void | Promise<void>,
): Promise<UnlistenFn> {
  return runWindowAction(() => getCurrentWindow().onCloseRequested(handler));
}

export function closeCurrentWindow(): Promise<void> {
  return runWindowAction(() => getCurrentWindow().close());
}
