import { useRafFn } from "@vueuse/core";

import { admitAiRequirements } from "../../../foundation/ai/ai-readiness-admission";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { ConversationTaskUpdate } from "../../../shared/contracts/generated/spaces/ConversationTaskUpdate";
import type { SubmitConversationTaskRequest } from "../../../shared/contracts/generated/spaces/SubmitConversationTaskRequest";
import { TITLE_UNITS } from "../model/conversations/answer-capture";
import { truncateUtf16 } from "../model/text";
import { restoreConversationDraftAfterFailure } from "./conversation-draft-recovery";
import { startConversationTask } from "./conversation-ipc";
import { pendingConversationMessage } from "./conversation-pending-message";
import { observeConversationRun } from "./conversation-run-observation";
import { conversationTaskRequest } from "./conversation-task-request";
import { settleConversationTask } from "./conversation-task-settlement";
import type {
  ConversationSubmissionInput,
  ConversationSubmissionState,
} from "./conversation-task-submission-contract";
import { recordLiveUpdate } from "./conversation-transcript";

type StartedTask = Awaited<ReturnType<typeof startConversationTask>>;
type Selection = { spaceId: string; conversationId: string };
interface ConversationTaskSubmissionOptions {
  input: ConversationSubmissionInput;
  state: ConversationSubmissionState;
  accepted: (task: StartedTask["accepted"], selection: Selection) => Promise<void>;
  settled: (task: StartedTask["accepted"], spaceId: string) => Promise<void>;
  /** Loads what the ledger recorded for a run, so the turn can read it once the stream ends. */
  loadActivity: (runId: string) => Promise<void>;
  restoreForSpace: (spaceId: string) => Promise<void>;
}

function canSubmitConversation(input: ConversationSubmissionInput, state: ConversationSubmissionState) {
  return !state.loading.value && !state.activeRunId.value && !input.hasUnresolvedFileReferences.value;
}

export function createConversationTaskSubmission(options: ConversationTaskSubmissionOptions) {
  const { input, state } = options;
  let generation = 0;
  let pendingUpdates: ConversationTaskUpdate[] = [];
  let pendingSubmission = 0;
  const flushRaf = useRafFn(() => flushPendingUpdates(pendingSubmission), {
    immediate: false,
    once: true,
  });

  function cancelPendingFlush() {
    flushRaf.pause();
    pendingUpdates = [];
  }

  function flushPendingUpdates(submitted: number) {
    flushRaf.pause();
    if (pendingUpdates.length === 0) return;
    const queued = pendingUpdates;
    pendingUpdates = [];
    if (submitted !== generation || !state.live.value) return;
    let next = state.live.value;
    let sawToolStart = false;
    for (const update of queued) {
      next = recordLiveUpdate(next, update);
      if (update.type === "tool_started") sawToolStart = true;
    }
    state.live.value = next;
    if (sawToolStart) state.activityRevision.value += 1;
  }

  function observe(task: StartedTask, request: SubmitConversationTaskRequest, submitted: number) {
    observeConversationRun({
      run: { id: task.accepted.runId, createdAt: Date.now() },
      title: input.conversation.value?.title || truncateUtf16(request.prompt, TITLE_UNITS),
      onUpdate: (run) => {
        if (submitted !== generation) return;
        state.activeRun.value = run;
        state.taskState.value = run.state;
        state.activityRevision.value += 1;
      },
    });
  }

  async function settle(task: StartedTask, selection: Selection, submitted: number) {
    try {
      if (submitted === generation) await options.accepted(task.accepted, selection);
    } catch (reason) {
      if (submitted === generation) state.error.value = getErrorMessage(reason);
    }
    const outcome = await task.settled;
    if (submitted !== generation) return;
    flushPendingUpdates(submitted);
    state.taskState.value = outcome.state;
    state.error.value = undefined;
    await settleConversationTask({
      accepted: task.accepted,
      outcome,
      spaceId: selection.spaceId,
      project: async (accepted, spaceId) => {
        // The live transcript stays on screen until what the run recorded — its stored answers
        // and its ledger — has been loaded to take its place; dropping it earlier would show the
        // turn as whatever an older load held.
        try {
          await Promise.all([options.settled(accepted, spaceId), options.loadActivity(accepted.runId)]);
        } finally {
          if (submitted === generation) state.live.value = undefined;
        }
      },
    });
  }

  async function finish(submitted: number) {
    if (submitted !== generation) return;
    cancelPendingFlush();
    state.loading.value = false;
    state.live.value = undefined;
    if (
      (state.taskState.value === "paused" || state.taskState.value === "waiting") &&
      state.activeSpaceId.value
    ) {
      state.activeRunId.value = undefined;
      try {
        await options.restoreForSpace(state.activeSpaceId.value);
      } catch (cause) {
        state.error.value = getErrorMessage(cause);
      }
    } else if (state.taskState.value !== "waiting") {
      state.activeRunId.value = undefined;
    }
  }

  function handleUpdate(update: ConversationTaskUpdate, submitted: number) {
    if (submitted !== generation || !state.live.value) return;
    pendingUpdates.push(update);
    const isDelta = update.type === "content_delta" || update.type === "thinking_delta";
    if (!isDelta) {
      flushPendingUpdates(submitted);
      return;
    }
    pendingSubmission = submitted;
    flushRaf.resume();
  }

  function clearPending(messageId: string) {
    if (input.messages.value.some((message) => message.id === messageId))
      input.messages.value = input.messages.value.filter((message) => message.id !== messageId);
  }

  /**
   * A conversation starts on its executor; one that is off or not installed is explained here,
   * while the draft is still in the composer, rather than by a failed launch.
   */
  async function admit(submitted: number) {
    const admitted = await admitAiRequirements([
      { kind: "routed", purpose: "agent", target: input.target.value },
    ]);
    return admitted && submitted === generation;
  }

  async function send() {
    if (!canSubmitConversation(input, state)) return;
    const request = conversationTaskRequest({
      spaceId: input.spaceId.value,
      conversation: input.conversation.value,
      prompt: input.prompt.value,
      target: input.target.value,
      attachments: input.attachments.value,
      extensions: input.extensions.value,
    });
    if (!request) return;
    const submitted = ++generation;
    let accepted = false;
    const selection = { spaceId: request.spaceId, conversationId: input.selectedConversationId.value };
    const pendingMessageId = `pending:${crypto.randomUUID()}`;
    const pendingMessage = pendingConversationMessage(
      request,
      {
        id: pendingMessageId,
        conversationId: selection.conversationId,
        branchId: input.conversation.value?.branchId ?? "",
      },
      input.visibleAttachments.value,
    );
    state.activeSpaceId.value = selection.spaceId;
    state.activeConversationId.value = selection.conversationId;
    state.loading.value = true;
    state.taskState.value = undefined;
    state.error.value = undefined;
    cancelPendingFlush();
    state.live.value = [];
    try {
      if (!(await admit(submitted))) return;
      await input.ensureSpacePersisted();
      await input.clearDraft(request);
      input.messages.value = [...input.messages.value, pendingMessage];
      const task = await startConversationTask(request, (update) => handleUpdate(update, submitted));
      accepted = true;
      if (submitted !== generation) return;
      state.activeRunId.value = task.accepted.runId;
      observe(task, request, submitted);
      await settle(task, selection, submitted);
    } catch (reason) {
      if (submitted === generation) {
        const failure = accepted
          ? reason
          : await restoreConversationDraftAfterFailure(input.restoreDraft, request, reason);
        state.error.value = getErrorMessage(failure);
      }
    } finally {
      clearPending(pendingMessageId);
      await finish(submitted);
    }
  }

  return {
    send,
    invalidate: () => {
      cancelPendingFlush();
      return (generation += 1);
    },
  };
}
