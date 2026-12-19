import { Channel, type InvokeArgs } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";

export type TauriInvokeArgs = InvokeArgs;
export { Channel as TauriChannel };

type InvokeHandlers = Parameters<typeof mockIPC>[0];

export function mockTauriIpc(cb: InvokeHandlers, options?: { shouldMockEvents?: boolean }) {
  mockIPC(cb, options);
}

export function mockTauriInvoke(handler: (...args: [string, ...unknown[]]) => unknown | Promise<unknown>) {
  mockIPC((command, args) => {
    const hasArgs = args && typeof args === "object" && Object.keys(args).length > 0;
    return hasArgs ? handler(command, args) : handler(command);
  });
}

export function clearTauriIpcMocks() {
  clearMocks();
}

export function emitTauriEvent(event: string, payload?: unknown) {
  return emit(event, payload);
}
