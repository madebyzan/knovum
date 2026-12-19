import type { MenuItemOptions } from "@tauri-apps/api/menu";
import type { open as openDialog } from "@tauri-apps/plugin-dialog";
import type { error as logError } from "@tauri-apps/plugin-log";

export type DesktopMenuItemOptions = MenuItemOptions;
export type DesktopDialogOpenFn = typeof openDialog;
export type DesktopLogFn = typeof logError;
