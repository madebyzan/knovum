import type { TauriCommandName } from "../../shared/contracts/generated/core/tauri-commands";
import type { RunControlReceipt } from "../../shared/contracts/generated/spaces/RunControlReceipt";
import { toast } from "../../shared/ui/toast";
import { getErrorMessage } from "../errors/error-format";
import { invokeCommand } from "../ipc/invoke-command";

type RunControlCommand = "cancel" | "pause";

const IPC_COMMAND_BY_RUN_CONTROL: Record<RunControlCommand, TauriCommandName> = {
  cancel: "plugin:spaces|cancel_run",
  pause: "plugin:spaces|pause_run",
};

export async function requestRunControl(command: RunControlCommand, runId: string): Promise<void> {
  const receipt = await invokeCommand<RunControlReceipt>(IPC_COMMAND_BY_RUN_CONTROL[command], { runId });
  for (const warning of receipt.interruptionErrors) toast.warning(getErrorMessage(warning));
}
