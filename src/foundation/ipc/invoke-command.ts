import { invoke } from "@tauri-apps/api/core";

import type { TauriCommandName } from "../../shared/contracts/generated/core/tauri-commands";
import { normalizeError } from "../errors/app-error";

type InvokeRest = Parameters<typeof invoke> extends [string, ...infer Rest] ? Rest : never;

export async function invokeCommand<T>(cmd: TauriCommandName, ...args: InvokeRest): Promise<T> {
  try {
    return await invoke<T>(cmd, ...args);
  } catch (cause) {
    throw normalizeError(cause);
  }
}
