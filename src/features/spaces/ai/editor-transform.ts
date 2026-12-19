import { aiExecutionTargetPayload, loadAiExecutionTarget } from "../../../foundation/ai/ai-execution";
import { createIpcChannel } from "../../../foundation/ipc/channel";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { EditorDocumentContext } from "../../../shared/contracts/generated/ai/EditorDocumentContext";
import type { EditorTransformAction } from "../../../shared/contracts/generated/ai/EditorTransformAction";
import type { EditorTransformCommandRequest } from "../../../shared/contracts/generated/ai/EditorTransformCommandRequest";
import type { TaskCompletionOutput } from "../../../shared/contracts/generated/ai/TaskCompletionOutput";
import type { TaskStreamEvent } from "../../../shared/contracts/generated/ai/TaskStreamEvent";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";

export interface EditorTextTransformInput {
  action: EditorTransformAction;
  text: string;
  jobId: string;
  target?: TaskTarget | undefined;
  instruction?: string | undefined;
  context?: EditorDocumentContext | undefined;
  previousDraft?: string | undefined;
  onEvent: (event: TaskStreamEvent) => void;
  signal: AbortSignal;
}

export async function transformEditorTextStream({
  action,
  text,
  jobId,
  target,
  instruction,
  context,
  previousDraft,
  onEvent,
  signal,
}: EditorTextTransformInput): Promise<string> {
  signal.throwIfAborted();
  const resolved = await loadAiExecutionTarget("writing", target);
  signal.throwIfAborted();
  const channel = createIpcChannel<TaskStreamEvent>(onEvent);
  const request: EditorTransformCommandRequest = {
    target: aiExecutionTargetPayload(resolved),
    action,
    text,
    ...(instruction ? { instruction } : {}),
    ...(context ? { context } : {}),
    ...(previousDraft ? { previousDraft } : {}),
  };
  const completion = await invokeCommand<TaskCompletionOutput>("plugin:ai|transform_editor_text_stream", {
    request,
    jobId,
    onEvent: channel,
  });
  return completion.text;
}
