import { Channel } from "@tauri-apps/api/core";

export function createIpcChannel<T>(onMessage?: (message: T) => void): Channel<T> {
  const channel = new Channel<T>(onMessage);
  if (onMessage && !channel.onmessage) {
    // oxlint-disable-next-line unicorn/prefer-add-event-listener -- Tauri Channel exposes its receiver through onmessage rather than EventTarget.
    channel.onmessage = onMessage;
  }
  return channel;
}
