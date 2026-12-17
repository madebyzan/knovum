import { getCurrentWindow, type Theme } from "@tauri-apps/api/window";

export type DesktopWindowTheme = Theme;

export function listenCurrentWindowThemeChanged(
  handler: (theme: DesktopWindowTheme) => void,
): Promise<() => void> {
  return getCurrentWindow().onThemeChanged(({ payload }) => handler(payload));
}

export function setCurrentWindowTheme(theme: DesktopWindowTheme | null): Promise<void> {
  return getCurrentWindow().setTheme(theme);
}

export function startCurrentWindowDragging(): Promise<void> {
  return getCurrentWindow().startDragging();
}
