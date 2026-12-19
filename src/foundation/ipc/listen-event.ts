import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { TauriEventMap } from "../../shared/contracts/generated/core/tauri-events";
import { normalizeError } from "../errors/app-error";

export type { UnlistenFn };

export async function listenEvent<K extends keyof TauriEventMap>(
  event: K,
  handler: (payload: TauriEventMap[K]) => void,
): Promise<UnlistenFn> {
  try {
    return await listen<TauriEventMap[K]>(event, ({ payload }) => handler(payload));
  } catch (cause) {
    throw normalizeError(cause);
  }
}

export async function emitEvent<K extends keyof TauriEventMap>(
  event: K,
  payload: TauriEventMap[K],
): Promise<void> {
  try {
    await emit(event, payload);
  } catch (cause) {
    throw normalizeError(cause);
  }
}
