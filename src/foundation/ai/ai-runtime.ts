import type { RoutingPurpose } from "../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskCompletionOutput } from "../../shared/contracts/generated/ai/TaskCompletionOutput";
import type { TaskStreamEvent } from "../../shared/contracts/generated/ai/TaskStreamEvent";
import type { TaskTarget } from "../../shared/contracts/generated/ai/TaskTarget";
import type { TauriCommandName } from "../../shared/contracts/generated/core/tauri-commands";
import { createIpcChannel } from "../ipc/channel";
import { invokeCommand } from "../ipc/invoke-command";
import { aiExecutionTargetPayload, loadAiExecutionTarget } from "./ai-execution";

export function cancelAiJob(jobId: string): Promise<void> {
  return invokeCommand<void>("plugin:ai|cancel_job", { jobId });
}

export interface StreamingAiCommandOptions<TRequest> {
  readonly command: TauriCommandName;
  readonly purpose: RoutingPurpose;
  readonly target?: TaskTarget | undefined;
  readonly jobId: string;
  readonly onEvent: (event: TaskStreamEvent) => void;
  readonly signal: AbortSignal;
  readonly buildRequest: (target: ReturnType<typeof aiExecutionTargetPayload>) => TRequest;
}

export async function runStreamingAiCommand<TRequest>(
  options: StreamingAiCommandOptions<TRequest>,
): Promise<string> {
  options.signal.throwIfAborted();
  const resolved = await loadAiExecutionTarget(options.purpose, options.target);
  options.signal.throwIfAborted();
  const channel = createIpcChannel<TaskStreamEvent>(options.onEvent);
  const request = options.buildRequest(aiExecutionTargetPayload(resolved));
  const handleAbort = () => {
    void cancelAiJob(options.jobId).catch(() => undefined);
  };
  options.signal.addEventListener("abort", handleAbort, { once: true });
  try {
    const completion = await invokeCommand<TaskCompletionOutput>(options.command, {
      request,
      jobId: options.jobId,
      onEvent: channel,
    });
    return completion.text;
  } finally {
    options.signal.removeEventListener("abort", handleAbort);
  }
}
