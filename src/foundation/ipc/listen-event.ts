import { emitTo, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

import type { TauriEventMap } from "../../shared/contracts/generated/core/tauri-events";
import { normalizeError } from "../errors/app-error";

export type { UnlistenFn };

/**
 * Subscribes the current desktop window to a typed Tauri event.
 *
 * Uses window-scoped targeting (`getCurrentWindow().listen`) instead of global `EventTarget::Any`
 * sniffing so broadcasts (`app.emit`) still reach every window while targeted emissions
 * (`app.emit_to(label, ...)`, e.g. macOS Application Menu editing commands) stay strictly isolated
 * to their destination window.
 */
export async function listenEvent<K extends keyof TauriEventMap>(
  event: K,
  handler: (payload: TauriEventMap[K]) => void,
): Promise<UnlistenFn> {
  try {
    return await getCurrentWindow().listen<TauriEventMap[K]>(event, ({ payload }) => handler(payload));
  } catch (cause) {
    throw normalizeError(cause);
  }
}

export async function emitEventToCurrentWindow<K extends keyof TauriEventMap>(
  event: K,
  payload: TauriEventMap[K],
): Promise<void> {
  try {
    await emitTo(getCurrentWindow().label, event, payload);
  } catch (cause) {
    throw normalizeError(cause);
  }
}
