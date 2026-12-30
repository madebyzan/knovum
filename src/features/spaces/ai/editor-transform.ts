import { runStreamingAiCommand } from "../../../foundation/ai/ai-runtime";
import type { EditorDocumentContext } from "../../../shared/contracts/generated/ai/EditorDocumentContext";
import type { EditorTransformAction } from "../../../shared/contracts/generated/ai/EditorTransformAction";
import type { EditorTransformCommandRequest } from "../../../shared/contracts/generated/ai/EditorTransformCommandRequest";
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

export function transformEditorTextStream({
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
  return runStreamingAiCommand<EditorTransformCommandRequest>({
    command: "plugin:ai|transform_editor_text_stream",
    purpose: "writing",
    target,
    jobId,
    onEvent,
    signal,
    buildRequest: (resolvedTarget) => ({
      target: resolvedTarget,
      action,
      text,
      ...(instruction ? { instruction } : {}),
      ...(context ? { context } : {}),
      ...(previousDraft ? { previousDraft } : {}),
    }),
  });
}
