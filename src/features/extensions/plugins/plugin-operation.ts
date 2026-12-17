import { decodeAppError } from "../../../foundation/errors/app-error";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { i18n } from "../../../foundation/i18n/instance";
import { createIpcChannel } from "../../../foundation/ipc/channel";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import { useTaskStore } from "../../../foundation/tasks/task-store";
import type { TauriCommandName } from "../../../shared/contracts/generated/core/tauri-commands";
import type { PluginOperationStage } from "../../../shared/contracts/generated/extensions/PluginOperationStage";

type ExtensionCommandName =
  Extract<TauriCommandName, `plugin:extensions|${string}`> extends `plugin:extensions|${infer Name}`
    ? Name
    : never;

const MESSAGE_KEY_BY_STAGE: Record<PluginOperationStage, string> = {
  reading: "extensions.plugins.stages.reading",
  validating: "extensions.plugins.stages.validating",
  committing: "extensions.plugins.stages.committing",
};

export async function runPluginOperation<T>(
  command: ExtensionCommandName,
  titleKey: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const tasks = useTaskStore();
  const jobId = crypto.randomUUID();
  const cancel = () => invokeCommand<void>("plugin:extensions|cancel_plugin_operation", { jobId });
  tasks.restoreRunning({ id: jobId, title: i18n.global.t(titleKey), startedAt: Date.now() }, cancel);
  const onStage = createIpcChannel<PluginOperationStage>((stage) => {
    tasks.indeterminate(jobId, i18n.global.t(MESSAGE_KEY_BY_STAGE[stage]));
    if (stage === "committing") tasks.setCancellation(jobId);
  });
  try {
    const response = await invokeCommand<T>(`plugin:extensions|${command}`, {
      ...payload,
      jobId,
      onStage,
    });
    tasks.succeed(jobId);
    return response;
  } catch (error) {
    const message = getErrorMessage(error);
    if (decodeAppError(error)?.code === "cancelled") {
      tasks.cancelled(jobId);
      throw new Error(i18n.global.t("extensions.plugins.tasks.cancelled"), { cause: error });
    }
    tasks.fail(jobId, message);
    throw error;
  }
}
