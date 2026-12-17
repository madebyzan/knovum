import { aiExecutionTargetPayload, loadAiExecutionTarget } from "../../../foundation/ai/ai-execution";
import { createIpcChannel } from "../../../foundation/ipc/channel";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { NarrationPreparationCommandRequest } from "../../../shared/contracts/generated/ai/NarrationPreparationCommandRequest";
import type { NarrationPreparationMode } from "../../../shared/contracts/generated/ai/NarrationPreparationMode";
import type { TaskCompletionOutput } from "../../../shared/contracts/generated/ai/TaskCompletionOutput";
import type { TaskStreamEvent } from "../../../shared/contracts/generated/ai/TaskStreamEvent";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";

export interface NarrationPreparationInput {
  mode: NarrationPreparationMode;
  text: string;
  jobId: string;
  target?: TaskTarget | undefined;
  onEvent: (event: TaskStreamEvent) => void;
  signal: AbortSignal;
}

export async function prepareNarrationScriptStream({
  mode,
  text,
  jobId,
  target,
  onEvent,
  signal,
}: NarrationPreparationInput): Promise<string> {
  signal.throwIfAborted();
  const resolved = await loadAiExecutionTarget("writing", target);
  signal.throwIfAborted();
  const channel = createIpcChannel<TaskStreamEvent>(onEvent);
  const request: NarrationPreparationCommandRequest = {
    target: aiExecutionTargetPayload(resolved),
    mode,
    text,
  };
  const completion = await invokeCommand<TaskCompletionOutput>("plugin:ai|prepare_narration_script_stream", {
    request,
    jobId,
    onEvent: channel,
  });
  return completion.text;
}
