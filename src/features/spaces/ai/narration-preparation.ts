import { runStreamingAiCommand } from "../../../foundation/ai/ai-runtime";
import type { NarrationPreparationCommandRequest } from "../../../shared/contracts/generated/ai/NarrationPreparationCommandRequest";
import type { NarrationPreparationMode } from "../../../shared/contracts/generated/ai/NarrationPreparationMode";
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

export function prepareNarrationScriptStream({
  mode,
  text,
  jobId,
  target,
  onEvent,
  signal,
}: NarrationPreparationInput): Promise<string> {
  return runStreamingAiCommand<NarrationPreparationCommandRequest>({
    command: "plugin:ai|prepare_narration_script_stream",
    purpose: "writing",
    target,
    jobId,
    onEvent,
    signal,
    buildRequest: (resolvedTarget) => ({
      target: resolvedTarget,
      mode,
      text,
    }),
  });
}
