import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { TauriEventMap } from "../../shared/contracts/generated/core/tauri-events";

export type { UnlistenFn };

export function listenEvent<K extends keyof TauriEventMap>(
  event: K,
  handler: (payload: TauriEventMap[K]) => void,
): Promise<UnlistenFn> {
  return listen<TauriEventMap[K]>(event, ({ payload }) => handler(payload));
}

export function emitEvent<K extends keyof TauriEventMap>(event: K, payload: TauriEventMap[K]): Promise<void> {
  return emit(event, payload);
}
